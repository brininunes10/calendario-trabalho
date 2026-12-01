// Remoto verdadeiro: Supabase. Fino de propósito; as regras estão em sync.js e no esquema.

import { EDITAVEIS, SO_INSERCAO, TABELAS, CHAVES } from './local.js';
import { maisRecente } from './sync.js';

const SUPABASE = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
const BUCKET = 'anexos';
const PAGINA = 1000; // limite por pedido do Supabase

// No servidor a chave leva o user_id (que o servidor preenche), exceto quando é o id.
const conflito = (t) => (CHAVES[t][0] === 'id' ? 'id' : ['user_id', ...CHAVES[t]].join(','));
const chaveDe = (t, linha) => Object.fromEntries(CHAVES[t].map((c) => [c, linha[c]]));
// Campos que só o servidor preenche (trigger); não se enviam.
const DO_SERVIDOR = ['versao', 'criada_em', 'criado_em', 'user_id'];
const sem = (linha, campos) => Object.fromEntries(Object.entries(linha).filter(([k]) => !campos.includes(k)));

function falhou(error) {
  if (error) throw Object.assign(new Error(error.message ?? String(error)), { causa: error });
}

export async function criarRemoto({ url, chave, createClient } = {}) {
  createClient ??= (await import(SUPABASE)).createClient;
  // detectSessionInUrl: false — as ligações dos e-mails (tokens no #) trata-as o app.js, que as guarda
  // e tira da barra de endereço antes de haver cliente (e sem estragar o #config=).
  const cliente = createClient(url, chave, {
    auth: { persistSession: true, storageKey: 'ponto-sessao', detectSessionInUrl: false, flowType: 'implicit' },
  });

  // Pedidos às tabelas e ao Storage. parar(): true depois de a app abandonar esta sincronização (vai
  // mudar de conta); verifica-se antes de cada pedido, porque um pedido feito depois disso já podia
  // levar a sessão da conta nova.
  function criarApi(parar = () => false) {
    const continuar = () => { if (parar()) throw new Error('sincronização abandonada'); };

    async function lerTabela(tabela) {
      const linhas = [];
      for (let i = 0; ; i += PAGINA) {
        // Ordem pela chave (única para a pessoa) para as páginas não saltarem nem repetirem linhas.
        continuar();
        let q = cliente.from(tabela).select('*');
        for (const c of CHAVES[tabela]) q = q.order(c);
        const { data, error } = await q.range(i, i + PAGINA - 1);
        falhou(error);
        linhas.push(...(data ?? []));
        if (!data || data.length < PAGINA) return linhas;
      }
    }

    return {
      // Lê sempre tudo (ver sync.js). Inclui as linhas marcadas como apagadas.
      async puxar() {
        const tabelas = {};
        for (const t of TABELAS) tabelas[t] = await lerTabela(t);
        return { tabelas };
      },

      async enviar(op) {
        const { tabela, tipo, linha } = op;
        if (SO_INSERCAO.includes(tabela)) {
          if (tipo !== 'insert') throw new Error(`${tabela}: só se acrescentam linhas`);
          continuar();
          // "on conflict do nothing": reenviar depois de um erro de rede não duplica nem altera.
          const { error } = await cliente.from(tabela).upsert(sem(linha, DO_SERVIDOR), { onConflict: 'id', ignoreDuplicates: true });
          return falhou(error);
        }
        if (!EDITAVEIS.includes(tabela)) throw new Error(`tabela desconhecida: ${tabela}`);
        // Apagar é um upsert com apagado = true (sync.js); não há DELETE.
        if (tipo !== 'upsert') throw new Error(`${tabela}: só upsert`);
        // Ganha a alteração mais recente: se o servidor já tem uma mais nova, fica a dele.
        continuar();
        let q = cliente.from(tabela).select('atualizado_em');
        for (const [c, v] of Object.entries(chaveDe(tabela, linha))) q = q.eq(c, v);
        const { data: existente, error: e1 } = await q.maybeSingle();
        falhou(e1);
        if (existente && maisRecente(existente.atualizado_em, linha.atualizado_em)) return;
        continuar();
        const { error } = await cliente.from(tabela).upsert(sem(linha, ['user_id']), { onConflict: conflito(tabela) });
        return falhou(error);
      },

      async enviarFicheiro(caminho, blob) {
        // Sem substituir: o bucket não deixa. Se já lá está (reenvio), conta como enviado.
        continuar();
        const { error } = await cliente.storage.from(BUCKET).upload(caminho, blob, { contentType: blob.type || undefined, upsert: false });
        if (!error) return;
        const jaExiste = String(error.statusCode ?? error.status ?? '') === '409' || /duplicate|already exists/i.test(error.message ?? '');
        if (!jaExiste) falhou(error);
      },

      // Exportar os meus dados: o ficheiro de um anexo (Blob).
      async baixarFicheiro(caminho) {
        continuar();
        const { data, error } = await cliente.storage.from(BUCKET).download(caminho);
        falhou(error);
        if (!data) throw new Error('ficheiro vazio');
        return data;
      },

      async urlTemporario(caminho) {
        const { data, error } = await cliente.storage.from(BUCKET).createSignedUrl(caminho, 3600);
        falhou(error);
        return data.signedUrl;
      },
    };
  }

  return {
    cliente,
    ...criarApi(),
    // A mesma ligação com uma paragem própria (sincronização da conta anterior antes de mudar de conta).
    comParagem: (parar) => criarApi(parar),

    // Apagar a minha conta: a Edge Function apagar-conta (supabase/functions) apaga tudo da conta do
    // token. token: o de uma sessão aberta agora mesmo com a palavra-passe (a função exige-o); vai no
    // Authorization em vez do da sessão guardada. Não se envia nenhum id: o servidor só usa o token.
    async apagarConta(token) {
      const { data, error } = await cliente.functions.invoke('apagar-conta', {
        method: 'POST',
        ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
      });
      if (error) throw Object.assign(new Error(error.message ?? String(error)), { causa: error, status: error.context?.status ?? 0 });
      return data;
    },

    // Lembretes (Definições → Lembretes): a inscrição deste aparelho na tabela "lembretes". Vão direto
    // ao servidor (precisam de rede), sem a fila: não são dados do calendário.
    lembretes: {
      async ler(endpoint) {
        const { data, error } = await cliente.from('lembretes').select('*').eq('endpoint', endpoint).maybeSingle();
        falhou(error);
        return data;
      },
      async guardar(linha) {
        const { error } = await cliente.from('lembretes').upsert(linha, { onConflict: 'user_id,endpoint' });
        falhou(error);
      },
      async apagar(endpoint) {
        const { error } = await cliente.from('lembretes').delete().eq('endpoint', endpoint);
        falhou(error);
      },
      async testar() {
        const { data, error } = await cliente.functions.invoke('lembretes', { method: 'POST', body: { teste: true } });
        if (error) throw Object.assign(new Error(error.message ?? String(error)), { causa: error, status: error.context?.status ?? 0 });
        return data;
      },
    },

    // Cliente de autenticação só em memória (não toca na sessão guardada): a app verifica uma ligação
    // de e-mail com ele e só depois decide se a sessão passa para o cliente principal (app.js).
    authTemporario: () => createClient(url, chave, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, flowType: 'implicit' },
    }).auth,
  };
}
