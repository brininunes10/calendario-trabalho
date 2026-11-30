// Apagar a conta de quem chama (Definições → Conta → Apagar a minha conta).
//
// Supabase Edge Function (Deno). Publicar: `supabase functions deploy apagar-conta`, ou no painel
// (Edge Functions → Deploy a new function → colar este ficheiro). Ver docs/instalar.md, passo 3.6.
//
// - Quem é: só pelo token da sessão (cabeçalho Authorization), verificado no servidor de
//   autenticação. Nunca se lê um id do pedido: cada pessoa só consegue apagar a própria conta.
// - Apaga com a chave de serviço (SUPABASE_SERVICE_ROLE_KEY e SUPABASE_URL existem sempre nas
//   Edge Functions; não é preciso configurar nada): primeiro os ficheiros em anexos/<id>/, depois
//   as linhas de todas as tabelas (por ordem, para as chaves estrangeiras) e por fim o utilizador.
// - Pode correr-se outra vez: se parar a meio, um novo pedido apaga o que faltou.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.45.4';

const BUCKET = 'anexos';
// Anexos antes das versões e das notas (chaves estrangeiras); as editáveis não têm dependências.
const TABELAS = ['anexos', 'nota_versoes', 'notas', 'pagamentos', 'licencas', 'recibos', 'dias', 'anos'];
const PAGINA = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Origens da app: o domínio próprio, o GitHub Pages e os testes locais. APP_ORIGENS (opcional,
// separadas por vírgulas) junta outras, para quem publicar a app noutro endereço.
const ORIGEM_PRINCIPAL = 'https://calendario.mealheiroapp.pt';
const EXTRA = (Deno.env.get('APP_ORIGENS') ?? '').split(',').map((o) => o.trim()).filter(Boolean);
function origemPermitida(origem: string): boolean {
  return origem === ORIGEM_PRINCIPAL
    || EXTRA.includes(origem)
    || /^https:\/\/[a-z0-9-]+\.github\.io$/i.test(origem)
    || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origem);
}

function cabecalhosCors(origem: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origemPermitida(origem) ? origem : ORIGEM_PRINCIPAL,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

// Todos os ficheiros de uma pasta do bucket (com subpastas), página a página.
async function caminhosDe(admin: SupabaseClient, pasta: string): Promise<string[]> {
  const caminhos: string[] = [];
  for (let offset = 0; ; offset += PAGINA) {
    const { data, error } = await admin.storage.from(BUCKET).list(pasta, { limit: PAGINA, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw error;
    for (const o of data ?? []) {
      const caminho = `${pasta}/${o.name}`;
      // Sem id é uma pasta.
      if (o.id == null) caminhos.push(...await caminhosDe(admin, caminho));
      else caminhos.push(caminho);
    }
    if (!data || data.length < PAGINA) return caminhos;
  }
}

async function apagarFicheiros(admin: SupabaseClient, uid: string): Promise<number> {
  const caminhos = await caminhosDe(admin, uid);
  for (let i = 0; i < caminhos.length; i += PAGINA) {
    const { error } = await admin.storage.from(BUCKET).remove(caminhos.slice(i, i + PAGINA));
    if (error) throw error;
  }
  return caminhos.length;
}

Deno.serve(async (pedido: Request) => {
  const cors = cabecalhosCors(pedido.headers.get('Origin') ?? '');
  const responder = (status: number, corpo: Record<string, unknown>) => new Response(JSON.stringify(corpo), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
  });

  if (pedido.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (pedido.method !== 'POST') return responder(405, { erro: 'método não permitido' });

  const url = Deno.env.get('SUPABASE_URL');
  const chaveServico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !chaveServico) return responder(500, { erro: 'função mal configurada' });

  // Quem chama: só o token da sessão conta.
  const token = (pedido.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return responder(401, { erro: 'sem sessão' });
  const admin = createClient(url, chaveServico, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { data: quem, error: erroSessao } = await admin.auth.getUser(token);
  const uid = quem?.user?.id ?? '';
  if (erroSessao || !UUID.test(uid)) return responder(401, { erro: 'sessão inválida' });

  try {
    const ficheiros = await apagarFicheiros(admin, uid);
    for (const tabela of TABELAS) {
      const { error } = await admin.from(tabela).delete().eq('user_id', uid);
      if (error) throw error;
    }
    const { error: erroUtilizador } = await admin.auth.admin.deleteUser(uid);
    // Já apagado (um pedido anterior chegou ao fim mas a resposta perdeu-se): conta como feito.
    if (erroUtilizador && erroUtilizador.status !== 404) throw erroUtilizador;
    return responder(200, { apagada: true, ficheiros });
  } catch (erro) {
    console.error('apagar-conta', uid, erro);
    return responder(500, { erro: 'não foi possível apagar a conta; tente outra vez' });
  }
});
