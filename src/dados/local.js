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
    db.createObjectStore('meta');
  };
  const db = await pedido(r);
  // Pede ao browser para não apagar estes dados quando falta espaço (o Safari apaga sem isto).
  globalThis.navigator?.storage?.persist?.().catch(() => {});

  async function emTransacao(lojas, modo, fn) {
    const t = db.transaction(lojas, modo);
    const feito = fim(t);
    const resultado = fn(t);
    await feito;
    return resultado instanceof IDBRequest ? resultado.result : resultado;
  }

  function aplicarNaLoja(t, op) {
    const loja = t.objectStore(tabelaValida(op.tabela));
    if (op.tipo === 'delete') loja.delete(chaveIdb(op.tabela, op.linha));
    else loja.put(op.linha);
  }

  return {
    nome,
    ler: (tabela) => emTransacao(tabelaValida(tabela), 'readonly', (t) => t.objectStore(tabela).getAll()),
    gravar: (tabela, linhas) => emTransacao(tabelaValida(tabela), 'readwrite', (t) => {
      for (const l of linhas) t.objectStore(tabela).put(l);
    }),
    apagar: (tabela, linhas) => emTransacao(tabelaValida(tabela), 'readwrite', (t) => {
      for (const l of linhas) t.objectStore(tabela).delete(chaveIdb(tabela, l));
    }),
    // Grava a linha e põe a op na fila na mesma transação: ou ficam as duas, ou nenhuma.
    // Com ficheiro (anexos), também o ficheiro entra na mesma transação.
    registar: (op, ficheiro = null) => emTransacao(ficheiro ? [op.tabela, 'fila', 'ficheiros'] : [op.tabela, 'fila'], 'readwrite', (t) => {
      aplicarNaLoja(t, op);
      if (ficheiro) t.objectStore('ficheiros').put(ficheiro, op.linha.id);
      t.objectStore('fila').add(op);
    }),
    fila: async () => (await emTransacao('fila', 'readonly', (t) => t.objectStore('fila').getAll()))
      .map(({ seq, ...op }) => op),
    porNaFila: (op) => emTransacao('fila', 'readwrite', (t) => { t.objectStore('fila').add(op); }),
    tirarDaFila: (id_local) => emTransacao('fila', 'readwrite', (t) => {
      const loja = t.objectStore('fila');
      const r = loja.index('id_local').getKey(id_local);
      r.onsuccess = () => { if (r.result !== undefined) loja.delete(r.result); };
    }),
    guardarFicheiro: (id, blob) => emTransacao('ficheiros', 'readwrite', (t) => { t.objectStore('ficheiros').put(blob, id); }),
    lerFicheiro: (id) => emTransacao('ficheiros', 'readonly', (t) => t.objectStore('ficheiros').get(id)),
    lerMeta: (chave) => emTransacao('meta', 'readonly', (t) => t.objectStore('meta').get(chave)),
    gravarMeta: (chave, valor) => emTransacao('meta', 'readwrite', (t) => { t.objectStore('meta').put(valor, chave); }),
    fechar: () => db.close(),
  };
}
