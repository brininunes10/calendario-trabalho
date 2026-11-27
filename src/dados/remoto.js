// Remoto verdadeiro: Supabase. Fino de propósito; as regras estão em sync.js e no esquema.

import { EDITAVEIS, SO_INSERCAO, TABELAS } from './local.js';
import { maisRecente } from './sync.js';

const SUPABASE = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
const BUCKET = 'anexos';
const PAGINA = 1000; // limite por pedido do Supabase

// Chave no servidor (com o user_id, que o servidor preenche).
const CONFLITO = { anos: 'user_id,ano', dias: 'user_id,data', recibos: 'user_id,ano,mes', licencas: 'id', pagamentos: 'id' };
const CHAVE = { anos: ['ano'], dias: ['data'], recibos: ['ano', 'mes'], licencas: ['id'], pagamentos: ['id'] };
const HORA = (t) => (EDITAVEIS.includes(t) ? 'atualizado_em' : t === 'anexos' ? 'criado_em' : 'criada_em');
// Campos que só o servidor preenche (trigger); não se enviam.
const DO_SERVIDOR = ['versao', 'criada_em', 'criado_em', 'user_id'];

// Margem para pedidos que acabam no servidor enquanto se lê (reler é inofensivo).
const MARGEM_MS = 2 * 60 * 1000;

function falhou(error) {
  if (error) throw Object.assign(new Error(error.message ?? String(error)), { causa: error });
}

const chaveDe = (tabela, linha) => Object.fromEntries(CHAVE[tabela].map((c) => [c, linha[c]]));

export async function criarRemoto({ url, chave, createClient } = {}) {
  createClient ??= (await import(SUPABASE)).createClient;
  const cliente = createClient(url, chave, { auth: { persistSession: true, storageKey: 'ponto-sessao' } });

  async function lerTabela(tabela, desde) {
    const linhas = [];
    for (let i = 0; ; i += PAGINA) {
      let q = cliente.from(tabela).select('*');
      if (desde) q = q.gt(HORA(tabela), desde);
      // Ordem estável (hora + chave) para as páginas não saltarem nem repetirem linhas.
      q = q.order(HORA(tabela));
      for (const c of CHAVE[tabela] ?? ['id']) q = q.order(c);
      const { data, error } = await q.range(i, i + PAGINA - 1);
      falhou(error);
      linhas.push(...(data ?? []));
      if (!data || data.length < PAGINA) return linhas;
    }
  }

  return {
    cliente,

    async puxar(desde) {
      const agora = new Date(Date.now() - MARGEM_MS).toISOString();
      const tabelas = {};
      for (const t of TABELAS) tabelas[t] = await lerTabela(t, desde);
      return { tabelas, agora };
    },

    async enviar(op) {
      const { tabela, tipo, linha } = op;
      if (SO_INSERCAO.includes(tabela)) {
        if (tipo !== 'insert') throw new Error(`${tabela}: só se acrescentam linhas`);
        const enviar = Object.fromEntries(Object.entries(linha).filter(([k]) => !DO_SERVIDOR.includes(k)));
        // "on conflict do nothing": reenviar depois de um erro de rede não duplica nem altera.
        const { error } = await cliente.from(tabela).upsert(enviar, { onConflict: 'id', ignoreDuplicates: true });
        return falhou(error);
      }
      if (!EDITAVEIS.includes(tabela)) throw new Error(`tabela desconhecida: ${tabela}`);
      if (tipo !== 'upsert' && tipo !== 'delete') throw new Error(`${tabela}: use upsert ou delete`);
      // Ganha a alteração mais recente: se o servidor já tem uma mais nova, fica a dele.
      // Num delete, a hora da alteração é a da op.
      let q = cliente.from(tabela).select('atualizado_em');
      for (const [c, v] of Object.entries(chaveDe(tabela, linha))) q = q.eq(c, v);
      const { data: existente, error: e1 } = await q.maybeSingle();
      falhou(e1);
      const hora = tipo === 'delete' ? op.criada_no_aparelho : linha.atualizado_em;
      if (existente && maisRecente(existente.atualizado_em, hora)) return;
      if (tipo === 'delete') {
        const { error } = await cliente.from(tabela).delete().match(chaveDe(tabela, linha));
        return falhou(error);
      }
      const enviar = Object.fromEntries(Object.entries(linha).filter(([k]) => k !== 'user_id'));
      const { error } = await cliente.from(tabela).upsert(enviar, { onConflict: CONFLITO[tabela] });
      return falhou(error);
    },

    async enviarFicheiro(caminho, blob) {
      // Sem substituir: o bucket não deixa. Se já lá está (reenvio), conta como enviado.
      const { error } = await cliente.storage.from(BUCKET).upload(caminho, blob, { contentType: blob.type || undefined, upsert: false });
      if (!error) return;
      const jaExiste = String(error.statusCode ?? error.status ?? '') === '409' || /duplicate|already exists/i.test(error.message ?? '');
      if (!jaExiste) falhou(error);
    },

    async urlTemporario(caminho) {
      const { data, error } = await cliente.storage.from(BUCKET).createSignedUrl(caminho, 3600);
      falhou(error);
      return data.signedUrl;
    },
  };
}
