// Sincronização: cada alteração grava logo na cópia local e entra na fila;
// a fila é enviada por ordem quando há rede e depois lê-se tudo do servidor
// (poucas centenas de linhas por ano; ler só "o que mudou desde" perderia
// edições feitas offline noutro aparelho, que chegam com hora anterior).

import { EDITAVEIS, SO_INSERCAO, TABELAS, chaveDe } from './local.js';

const agoraIso = () => new Date().toISOString();
const novoId = () => globalThis.crypto.randomUUID();

// Hora como hora (o servidor devolve '+00:00', o aparelho 'Z' com milésimos).
export const maisRecente = (a, b) => (Date.parse(a ?? '') || 0) > (Date.parse(b ?? '') || 0);

// Todas as colunas numéricas do servidor são int: um número decimal ou acima de 2 147 483 647
// seria recusado (22003) e a alteração ficava presa na fila. Recusa-se já, antes de gravar.
const INT_MIN = -(2 ** 31);
const INT_MAX = 2 ** 31 - 1;
function numerosValidos(linha) {
  for (const [campo, v] of Object.entries(linha ?? {})) {
    if (typeof v === 'number' && !(Number.isInteger(v) && v >= INT_MIN && v <= INT_MAX)) {
      throw new Error(`${campo}: valor fora do intervalo (${v})`);
    }
  }
}

function validar(op) {
  if (!TABELAS.includes(op.tabela)) throw new Error(`tabela desconhecida: ${op.tabela}`);
  numerosValidos(op.linha);
  if (SO_INSERCAO.includes(op.tabela) && op.tipo !== 'insert') {
    throw new Error(`${op.tabela}: só se acrescentam linhas, nunca se alteram nem apagam`);
  }
  if (EDITAVEIS.includes(op.tabela) && op.tipo !== 'upsert' && op.tipo !== 'delete') {
    throw new Error(`${op.tabela}: use upsert ou delete`);
  }
}

export function criarSync(local, remoto) {
  let n = 0;
  let emCurso = null;
  const ouvintes = new Set();
  const avisar = () => { for (const fn of ouvintes) { try { fn(); } catch { /* um ouvinte não trava os outros */ } } };
  const contar = async () => { n = (await local.fila()).length; avisar(); };
  const pronto = contar();

  async function aplicar(op) {
    await registarOp(op);
    await contar();
  }

  // Várias alterações seguidas (ex.: "Aplicar até…"): cada uma na sua transação, pela ordem,
  // e um só aviso no fim (os ecrãs redesenham uma vez). Valida todas antes de gravar a primeira.
  async function aplicarVarias(ops) {
    for (const op of ops) validar(op);
    try {
      for (const op of ops) await registarOp(op);
    } finally {
      await contar();
    }
  }

  async function registarOp(op) {
    validar(op);
    await pronto;
    const quando = op.criada_no_aparelho ?? agoraIso();
    let tipo = op.tipo;
    let linha = { ...op.linha };
    if (tipo === 'delete') {
      // Apagar é marcar: vai como upsert com apagado = true e a hora do apagar,
      // para "ganha a mais recente" valer também contra edições mais antigas.
      const k = chaveDe(op.tabela, linha);
      const existente = (await local.ler(op.tabela, { comApagadas: true })).find((l) => chaveDe(op.tabela, l) === k);
      if (!existente) throw new Error(`${op.tabela}: nada para apagar em ${k}`);
      linha = { ...existente, ...linha, apagado: true };
      tipo = 'upsert';
    } else if (tipo === 'upsert') linha.apagado = false;
    // Sempre a hora desta alteração: uma linha copiada ({...linha, campo}) traz a hora antiga
    // e perderia contra o servidor. Para fixar a hora, passa-se op.criada_no_aparelho.
    if (tipo === 'upsert') linha.atualizado_em = quando;
    if (op.tipo === 'insert') {
      const campo = op.tabela === 'anexos' ? 'criado_no_aparelho' : 'criada_no_aparelho';
      if (!linha[campo]) linha[campo] = quando;
    }
    const completa = { tabela: op.tabela, tipo, linha, id_local: op.id_local ?? novoId(), criada_no_aparelho: quando };
    const ficheiro = op.ficheiro ?? null;
    if (ficheiro && op.tabela !== 'anexos') throw new Error('só os anexos levam ficheiro');
    // Um anexo sem ficheiro ficaria partido para sempre: recusa-se já.
    if (op.tabela === 'anexos' && !ficheiro) throw new Error(`anexo ${linha.id} sem ficheiro`);
    // Linha, ficheiro e fila na mesma transação: ou fica tudo, ou nada.
    await local.registar(completa, ficheiro);
  }

  async function enviarFila() {
    const fila = await local.fila();
    let enviadas = 0;
    for (const op of fila) {
      try {
        // O ficheiro vai antes da linha do anexo (a linha aponta para ele).
        if (op.tabela === 'anexos') {
          const blob = await local.lerFicheiro(op.linha.id);
          // Sem ficheiro não se envia a linha: fica na fila e a sincronização pára aqui.
          if (!blob) throw new Error(`anexo ${op.linha.id} sem ficheiro no aparelho`);
          await remoto.enviarFicheiro(op.linha.caminho, blob);
        }
        await remoto.enviar(op);
        await local.tirarDaFila(op.id_local);
        enviadas++;
        await contar();
      } catch (erro) {
        // Pára no primeiro erro: o resto espera, pela mesma ordem (pai antes dos filhos).
        return { enviadas, falhadas: fila.length - enviadas, erro, op };
      }
    }
    return { enviadas, falhadas: 0 };
  }

  // Tira da fila uma alteração que o servidor recusa (escolha da pessoa). A linha sai também da
  // cópia local, para a próxima leitura trazer a do servidor; fica se outra alteração na fila é
  // da mesma linha. Primeiro sai a linha e só depois a op: se falhar a meio, a op continua na fila.
  async function descartar(idLocal) {
    await pronto;
    const fila = await local.fila();
    const op = fila.find((o) => o.id_local === idLocal);
    if (!op) return;
    const k = chaveDe(op.tabela, op.linha);
    const outra = fila.some((o) => o !== op && o.tabela === op.tabela && chaveDe(o.tabela, o.linha) === k);
    if (!outra) await local.apagar(op.tabela, [op.linha]);
    await local.tirarDaFila(idLocal);
    await contar();
  }

  // Junta o que veio do servidor, tabela a tabela. A decisão (o que está na fila fica como está;
  // nas editáveis ganha o mais recente e sai o que o servidor não tem) corre dentro da mesma
  // transação que grava (local.trocar): uma alteração feita a meio entra antes ou depois, nunca no meio.
  async function juntar({ tabelas }) {
    for (const [tabela, linhas] of Object.entries(tabelas ?? {})) {
      if (!TABELAS.includes(tabela)) continue;
      await local.trocar(tabela, (fila, locais) => {
        const pendentes = new Set(fila.filter((op) => op.tabela === tabela).map((op) => chaveDe(tabela, op.linha)));
        const atuais = new Map(locais.map((l) => [chaveDe(tabela, l), l]));
        const gravar = [];
        const vistas = new Set();
        for (const l of linhas) {
          const k = chaveDe(tabela, l);
          vistas.add(k);
          if (pendentes.has(k)) continue;
          const aqui = atuais.get(k);
          if (EDITAVEIS.includes(tabela) && aqui && maisRecente(aqui.atualizado_em, l.atualizado_em)) continue;
          gravar.push(l);
        }
        // O que o servidor não tem e não está na fila não existe: sai do aparelho.
        // Só nas tabelas editáveis: notas, versões e anexos nunca se apagam no aparelho.
        const apagar = EDITAVEIS.includes(tabela)
          ? [...atuais].filter(([k]) => !vistas.has(k) && !pendentes.has(k)).map(([, l]) => l) : [];
        return { gravar, apagar };
      });
    }
  }

  async function correr() {
    await pronto;
    const r = await enviarFila();
    if (r.falhadas) return r;
    try {
      await juntar(await remoto.puxar());
      avisar();
    } catch (erro) {
      return { ...r, erro };
    }
    return r;
  }

  return {
    pronto,
    aplicar,
    aplicarVarias,
    descartar,
    // Uma de cada vez: um pedido enquanto outra corre espera pela mesma.
    sincronizar: () => (emCurso ??= correr().finally(() => { emCurso = null; })),
    pendentes: () => n,
    aoMudar: (fn) => { ouvintes.add(fn); return () => ouvintes.delete(fn); },
  };
}

// Contexto para a lógica dos dias e totais (Tarefa 2). local.ler já deixa de fora as apagadas.
export async function ctxDe(local) {
  const [anos, dias, licencas, recibos, pagamentos] = await Promise.all(
    ['anos', 'dias', 'licencas', 'recibos', 'pagamentos'].map((t) => local.ler(t)),
  );
  return {
    anos: new Map(anos.map((a) => [a.ano, a])),
    marcacoes: new Map(dias.map((d) => [d.data, d.tipo])),
    meios: new Set(dias.filter((d) => d.meio).map((d) => d.data)), // meio dia de férias ou de falta
    licencas,
    recibos: new Map(recibos.map((r) => [`${r.ano}-${String(r.mes).padStart(2, '0')}`, { dias_pagos: r.dias_pagos, valor_cent: r.valor_cent ?? null }])),
    pagamentos,
  };
}
