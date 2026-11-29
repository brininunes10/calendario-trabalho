// Cópia local dos dados (IndexedDB): a app lê e grava sempre aqui.
// A fila guarda as alterações por enviar, pela ordem em que foram feitas.

export const EDITAVEIS = ['anos', 'dias', 'recibos', 'licencas', 'pagamentos'];
export const SO_INSERCAO = ['notas', 'nota_versoes', 'anexos'];
export const TABELAS = [...EDITAVEIS, ...SO_INSERCAO];

// Chave de cada tabela no aparelho (no servidor junta-se o user_id).
export const CHAVES = {
  anos: ['ano'],
  dias: ['data'],
  recibos: ['ano', 'mes'],
  licencas: ['id'],
  pagamentos: ['id'],
  notas: ['id'],
  nota_versoes: ['id'],
  anexos: ['id'],
};

export const chaveDe = (tabela, linha) => JSON.stringify(CHAVES[tabela].map((c) => linha[c]));

// Caminho do ficheiro no Storage: <user_id>/<uuid>.<extensão>. Sem o nome original
// (fica na coluna "nome"): o Storage recusa acentos e espaços no caminho.
export function caminhoAnexo(user_id, id, nome) {
  const ponto = nome.lastIndexOf('.');
  const ext = ponto > 0 ? nome.slice(ponto + 1).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '') : '';
  return `${user_id}/${id}.${ext || 'bin'}`;
}

const pedido = (r) => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
const fim = (t) => new Promise((ok, ko) => {
  t.oncomplete = () => ok();
  t.onerror = () => ko(t.error);
  t.onabort = () => ko(t.error ?? new Error('transação abortada'));
});

function tabelaValida(tabela) {
  if (!CHAVES[tabela]) throw new Error(`tabela desconhecida: ${tabela}`);
  return tabela;
}

const chaveIdb = (tabela, linha) => {
  const k = CHAVES[tabela].map((c) => linha[c]);
  return k.length === 1 ? k[0] : k;
};

export async function abrir(nome = 'ponto') {
  const r = indexedDB.open(nome, 1);
  r.onupgradeneeded = () => {
    const db = r.result;
    for (const t of TABELAS) {
      const k = CHAVES[t];
      db.createObjectStore(t, { keyPath: k.length === 1 ? k[0] : k });
    }
    db.createObjectStore('fila', { keyPath: 'seq', autoIncrement: true }).createIndex('id_local', 'id_local', { unique: true });
    db.createObjectStore('ficheiros');
  };
  const db = await pedido(r);
  // Outro separador quer apagar a base (terminar sessão, outra conta): fecha-se esta ligação para
  // não o bloquear e recarrega-se, para este separador não ficar a mostrar dados que já não existem.
  db.onversionchange = () => { db.close(); globalThis.location?.reload?.(); };
  // Pede ao browser para não apagar estes dados quando falta espaço (o Safari apaga sem isto).
  globalThis.navigator?.storage?.persist?.().catch(() => {});

  async function emTransacao(lojas, modo, fn) {
    const t = db.transaction(lojas, modo);
    const feito = fim(t);
    const resultado = fn(t);
    await feito;
    return resultado instanceof IDBRequest ? resultado.result : resultado;
  }

  return {
    nome,
    // Linhas marcadas como apagadas só aparecem com { comApagadas: true } (para a sincronização).
    ler: async (tabela, { comApagadas = false } = {}) => {
      const linhas = await emTransacao(tabelaValida(tabela), 'readonly', (t) => t.objectStore(tabela).getAll());
      return comApagadas ? linhas : linhas.filter((l) => !l.apagado);
    },
    gravar: (tabela, linhas) => emTransacao(tabelaValida(tabela), 'readwrite', (t) => {
      for (const l of linhas) t.objectStore(tabela).put(l);
    }),
    apagar: (tabela, linhas) => emTransacao(tabelaValida(tabela), 'readwrite', (t) => {
      for (const l of linhas) t.objectStore(tabela).delete(chaveIdb(tabela, l));
    }),
    // Grava a linha e põe a op na fila na mesma transação: ou ficam as duas, ou nenhuma.
    // Com ficheiro (anexos), também o ficheiro entra na mesma transação.
    registar: (op, ficheiro = null) => emTransacao(ficheiro ? [op.tabela, 'fila', 'ficheiros'] : [op.tabela, 'fila'], 'readwrite', (t) => {
      t.objectStore(tabelaValida(op.tabela)).put(op.linha);
      if (ficheiro) t.objectStore('ficheiros').put(ficheiro, op.linha.id);
      t.objectStore('fila').add(op);
    }),
    // Lê a fila e as linhas da tabela e grava o que decidir() devolver, tudo numa só transação
    // (readwrite sobre a tabela e a fila): nenhuma alteração do aparelho entra a meio.
    // decidir(fila, linhas) → { gravar: [...], apagar: [...] }, síncrono.
    trocar: (tabela, decidir) => emTransacao([tabelaValida(tabela), 'fila'], 'readwrite', (t) => {
      const loja = t.objectStore(tabela);
      const rFila = t.objectStore('fila').getAll();
      const rLinhas = loja.getAll();
      let lidos = 0;
      const depois = () => {
        if (++lidos < 2) return;
        const { gravar = [], apagar = [] } = decidir(rFila.result, rLinhas.result);
        for (const l of gravar) loja.put(l);
        for (const l of apagar) loja.delete(chaveIdb(tabela, l));
      };
      rFila.onsuccess = depois;
      rLinhas.onsuccess = depois;
    }),
    fila: async () => (await emTransacao('fila', 'readonly', (t) => t.objectStore('fila').getAll()))
      .map(({ seq, ...op }) => op),
    tirarDaFila: (id_local) => emTransacao('fila', 'readwrite', (t) => {
      const loja = t.objectStore('fila');
      const r = loja.index('id_local').getKey(id_local);
      r.onsuccess = () => { if (r.result !== undefined) loja.delete(r.result); };
    }),
    lerFicheiro: (id) => emTransacao('ficheiros', 'readonly', (t) => t.objectStore('ficheiros').get(id)),
    fechar: () => db.close(),
  };
}

// Apaga a cópia local inteira (terminar sessão, mudar de ligação). As chaves locais não têm
// user_id: os dados de uma conta não podem ficar para a próxima. Fecha antes a ligação aberta.
// Outro separador com uma versão antiga aberta (sem onversionchange) bloqueia: falha com
// { bloqueada: true } em vez de ficar à espera.
export function apagarBase(nome, aberta = null) {
  try { aberta?.fechar(); } catch { /* já fechada */ }
  return new Promise((ok, ko) => {
    const r = indexedDB.deleteDatabase(nome);
    r.onsuccess = () => ok();
    r.onerror = () => ko(r.error);
    r.onblocked = () => ko(Object.assign(new Error('base bloqueada por outro separador'), { bloqueada: true }));
  });
}
