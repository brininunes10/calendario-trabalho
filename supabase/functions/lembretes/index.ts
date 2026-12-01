// Lembretes (notificações). Supabase Edge Function (Deno). Ver docs/instalar.md, passo 3.7.
//
// Dois pedidos:
// - Da tarefa agendada (pg_cron, de hora a hora): cabeçalho x-lembretes-segredo igual ao segredo
//   LEMBRETES_SEGREDO. Só faz alguma coisa às 19:00 de Lisboa (ou com { forcar: true }). Para cada
//   inscrição, vê os lembretes do dia (regras.js) e manda os que ainda não mandou (lembretes_enviados).
// - Da app, "Enviar um teste": com a sessão da pessoa (Authorization) e { teste: true }. Manda uma
//   notificação de teste só para as inscrições dessa conta.
//
// Chaves: VAPID_PUBLICA, VAPID_PRIVADA, VAPID_CONTACTO (mailto:…) e LEMBRETES_SEGREDO, nos segredos
// da função (Edge Functions → Secrets) ou, se lá não estiverem, no Vault do Supabase (lidas pela
// função SQL lembretes_segredos, que só a chave de serviço pode chamar; ver schema.sql).
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem.
// Inscrições que o serviço de notificações diz já não existirem (404 ou 410) são apagadas.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.45.4';
import webpush from 'npm:web-push@3.6.7';
import { lembretesDoDia, agoraEmLisboa, somarDias } from './regras.js';

type Inscricao = {
  id: string; user_id: string; endpoint: string; p256dh: string; auth: string;
  recibo: boolean; recibo_dia: number; transitadas: boolean; ferias: boolean;
};

const ORIGEM_PRINCIPAL = 'https://calendario.mealheiroapp.pt';
const HORA = 19;

function cabecalhosCors(origem: string): Record<string, string> {
  const permitida = origem === ORIGEM_PRINCIPAL || /^https:\/\/[a-z0-9-]+\.github\.io$/i.test(origem)
    || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origem);
  return {
    'Access-Control-Allow-Origin': permitida ? origem : ORIGEM_PRINCIPAL,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    Vary: 'Origin',
  };
}

// Manda uma notificação; devolve 'ok', 'expirada' (apagar a inscrição) ou 'erro'.
async function enviar(i: Inscricao, mensagem: { titulo: string; corpo: string; chave: string }) {
  try {
    await webpush.sendNotification(
      { endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } },
      JSON.stringify({ titulo: mensagem.titulo, corpo: mensagem.corpo, etiqueta: mensagem.chave }),
      { TTL: 12 * 3600, urgency: 'normal' },
    );
    return 'ok';
  } catch (erro) {
    const status = (erro as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return 'expirada';
    console.error('lembretes: envio', status, (erro as Error).message);
    return 'erro';
  }
}

// Dados de uma conta para as regras: anos, recibos e os dias marcados do ano passado ao próximo.
async function dadosDe(admin: SupabaseClient, uid: string, hoje: string) {
  const ano = Number(hoje.slice(0, 4));
  const [anos, recibos, dias] = await Promise.all([
    admin.from('anos').select('ano, inicio, ferias_transitadas').eq('user_id', uid).eq('apagado', false),
    admin.from('recibos').select('ano, mes').eq('user_id', uid).eq('apagado', false),
    admin.from('dias').select('data, tipo, meio').eq('user_id', uid).eq('apagado', false)
      .gte('data', `${ano - 1}-01-01`).lte('data', somarDias(`${ano}-12-31`, 1)),
  ]);
  for (const r of [anos, recibos, dias]) if (r.error) throw r.error;
  return {
    anos: new Map((anos.data ?? []).map((a) => [a.ano, a])),
    recibos: new Set((recibos.data ?? []).map((r) => `${r.ano}-${String(r.mes).padStart(2, '0')}`)),
    dias: new Map((dias.data ?? []).map((d) => [d.data, { tipo: d.tipo, meio: d.meio }])),
  };
}

// Chaves guardadas no Vault (nome → valor). Sem a função SQL ou sem chaves: vazio.
async function chavesDoCofre(admin: SupabaseClient): Promise<Record<string, string>> {
  const { data, error } = await admin.rpc('lembretes_segredos');
  if (error) return {};
  return Object.fromEntries((data ?? []).map((l: { nome: string; valor: string }) => [l.nome, l.valor]));
}

Deno.serve(async (pedido: Request) => {
  const cors = cabecalhosCors(pedido.headers.get('Origin') ?? '');
  const responder = (status: number, corpo: Record<string, unknown>) => new Response(JSON.stringify(corpo), {
    status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
  });
  if (pedido.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (pedido.method !== 'POST') return responder(405, { erro: 'método não permitido' });

  const sistema = (k: string) => Deno.env.get(k) ?? '';
  if (!sistema('SUPABASE_SERVICE_ROLE_KEY')) return responder(500, { erro: 'função mal configurada' });
  const admin = createClient(sistema('SUPABASE_URL'), sistema('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const cofre = await chavesDoCofre(admin);
  const env = (k: string) => sistema(k) || cofre[k] || '';
  if (!env('VAPID_PUBLICA') || !env('VAPID_PRIVADA')) return responder(500, { erro: 'função mal configurada' });
  webpush.setVapidDetails(env('VAPID_CONTACTO') || 'mailto:suporte@mealheiroapp.pt', env('VAPID_PUBLICA'), env('VAPID_PRIVADA'));
  const corpo = await pedido.json().catch(() => ({}));

  // Teste pedido pela app: só as inscrições de quem pede.
  if (corpo?.teste) {
    const token = (pedido.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
    const { data: quem, error } = await admin.auth.getUser(token);
    if (error || !quem?.user) return responder(401, { erro: 'sessão inválida' });
    const { data: inscricoes, error: e2 } = await admin.from('lembretes').select('*').eq('user_id', quem.user.id);
    if (e2) return responder(500, { erro: 'não foi possível ler as inscrições' });
    let enviadas = 0;
    for (const i of (inscricoes ?? []) as Inscricao[]) {
      const r = await enviar(i, { chave: 'teste', titulo: 'Calendário', corpo: 'Os lembretes estão ligados neste aparelho.' });
      if (r === 'expirada') await admin.from('lembretes').delete().eq('id', i.id);
      if (r === 'ok') enviadas++;
    }
    return responder(200, { enviadas });
  }

  // Tarefa agendada.
  const segredo = env('LEMBRETES_SEGREDO');
  if (!segredo || pedido.headers.get('x-lembretes-segredo') !== segredo) return responder(401, { erro: 'não autorizado' });
  const { data: hoje, hora } = agoraEmLisboa();
  if (hora !== HORA && !corpo?.forcar) return responder(200, { feito: false, hora });

  const { data: inscricoes, error } = await admin.from('lembretes').select('*');
  if (error) return responder(500, { erro: 'não foi possível ler as inscrições' });
  const porConta = new Map<string, Inscricao[]>();
  for (const i of (inscricoes ?? []) as Inscricao[]) porConta.set(i.user_id, [...(porConta.get(i.user_id) ?? []), i]);

  let enviadas = 0;
  let falhas = 0;
  for (const [uid, lista] of porConta) {
    try {
      const dados = await dadosDe(admin, uid, hoje);
      for (const i of lista) {
        for (const m of lembretesDoDia(hoje, i, dados)) {
          // Marca primeiro: duas execuções seguidas não mandam o mesmo lembrete duas vezes.
          const { error: jaFoi } = await admin.from('lembretes_enviados').insert({ lembrete_id: i.id, chave: m.chave });
          if (jaFoi) continue;
          const r = await enviar(i, m);
          if (r === 'expirada') { await admin.from('lembretes').delete().eq('id', i.id); break; }
          if (r === 'ok') enviadas++; else falhas++;
        }
      }
    } catch (erro) {
      falhas++;
      console.error('lembretes: conta', uid, erro);
    }
  }
  // Registos de envio com mais de 400 dias já não servem para nada.
  await admin.from('lembretes_enviados').delete().lt('enviado_em', new Date(Date.now() - 400 * 864e5).toISOString());
  return responder(200, { feito: true, hoje, enviadas, falhas });
});
