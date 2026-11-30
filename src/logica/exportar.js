// Exportar os meus dados (Definições → Conta): monta o conteúdo do ZIP a partir das linhas e dos
// ficheiros já recolhidos. Puro: não lê a rede nem o aparelho, não cria o ZIP (isso é em ui/conta.js).
//
// Resultado: { nome, ficheiros } com ficheiros = { 'dados.json': texto, 'LEIA-ME.txt': texto,
// 'anexos/<nome>': Uint8Array, … }.

export const TABELAS_EXPORTADAS = ['anos', 'dias', 'recibos', 'licencas', 'pagamentos', 'notas', 'nota_versoes', 'anexos'];
const EDITAVEIS = ['anos', 'dias', 'recibos', 'licencas', 'pagamentos'];

export const nomeZip = (hoje) => `calendario-dados-${hoje}.zip`;

const MAX_NOME = 100;

// Nome de ficheiro seguro em qualquer sistema (Windows, macOS, iPhone): sem pastas, sem caracteres
// proibidos nem de controlo, sem pontos ou espaços nas pontas. Mantém acentos e a extensão.
export function nomeSeguro(nome, reserva = 'anexo') {
  let n = String(nome ?? '').normalize('NFC')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, '');
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)) n = `_${n}`;
  if (n.length > MAX_NOME) {
    const ponto = n.lastIndexOf('.');
    const ext = ponto > 0 && n.length - ponto <= 10 ? n.slice(ponto) : '';
    n = n.slice(0, MAX_NOME - ext.length).trimEnd() + ext;
  }
  return n || reserva;
}

// 'recibo.pdf' já usado → 'recibo (2).pdf', 'recibo (3).pdf'… (sem distinguir maiúsculas: Windows e macOS não distinguem).
function nomeUnico(nome, usados) {
  const ponto = nome.lastIndexOf('.');
  const base = ponto > 0 ? nome.slice(0, ponto) : nome;
  const ext = ponto > 0 ? nome.slice(ponto) : '';
  let candidato = nome;
  for (let i = 2; usados.has(candidato.toLowerCase()); i++) candidato = `${base} (${i})${ext}`;
  usados.add(candidato.toLowerCase());
  return candidato;
}

const porOrdem = (a, b) => String(a.criado_em ?? a.criado_no_aparelho ?? '').localeCompare(String(b.criado_em ?? b.criado_no_aparelho ?? ''))
  || String(a.id).localeCompare(String(b.id));

// tabelas: { anos: [...], …, anexos: [...] } (com as linhas marcadas como apagadas).
// conteudos: Map id do anexo → Uint8Array (os ficheiros que se conseguiram obter).
// falhas: Map id do anexo → motivo (texto) dos que não se conseguiram obter.
// origem: 'servidor' (lido agora do servidor) ou 'aparelho' (cópia deste aparelho, sem rede).
export function montarExportacao({ tabelas, conteudos = new Map(), falhas = new Map(), origem, exportadoEm, hoje, versao, email = null, pendentes = 0 }) {
  const usados = new Set();
  const anexos = [...(tabelas.anexos ?? [])].sort(porOrdem);
  const ficheiros = {};
  const emFalta = [];
  const linhasAnexos = anexos.map((a) => {
    const dados = conteudos.get(a.id);
    if (!dados) {
      emFalta.push({ id: a.id, nome: a.nome, caminho: a.caminho, motivo: falhas.get(a.id) ?? 'ficheiro não encontrado' });
      return { ...a, ficheiro_no_zip: null };
    }
    const caminho = `anexos/${nomeUnico(nomeSeguro(a.nome, `anexo-${String(a.id).slice(0, 8)}`), usados)}`;
    ficheiros[caminho] = dados;
    return { ...a, ficheiro_no_zip: caminho };
  });

  const saida = {};
  for (const t of TABELAS_EXPORTADAS) {
    const linhas = t === 'anexos' ? linhasAnexos : [...(tabelas[t] ?? [])];
    // Nas tabelas editáveis, apagar é marcar: todas as linhas levam "apagado" (true ou false).
    saida[t] = EDITAVEIS.includes(t) ? linhas.map((l) => ({ ...l, apagado: Boolean(l.apagado) })) : linhas;
  }

  const dados = {
    app: 'Calendário',
    versao_app: versao,
    exportado_em: exportadoEm,
    origem,
    ...(email ? { email } : {}),
    alteracoes_por_enviar: pendentes,
    tabelas: saida,
    anexos_em_falta: emFalta,
  };

  return {
    nome: nomeZip(hoje),
    ficheiros: {
      'LEIA-ME.txt': leiaMe({ origem, exportadoEm, versao, saida, emFalta, pendentes, nAnexos: anexos.length - emFalta.length }),
      'dados.json': `${JSON.stringify(dados, null, 2)}\n`,
      ...ficheiros,
    },
  };
}

const contar = (n, um, varios) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);

function leiaMe({ origem, exportadoEm, versao, saida, emFalta, pendentes, nAnexos }) {
  const ativas = (t) => saida[t].filter((l) => !l.apagado).length;
  const apagadas = EDITAVEIS.reduce((s, t) => s + saida[t].length - ativas(t), 0);
  const linhas = [
    'Calendário: os seus dados',
    '=========================',
    '',
    `Exportado em ${exportadoEm} (hora UTC), pela versão ${versao} da app.`,
    '',
    origem === 'servidor'
      ? 'Os dados foram lidos do servidor no momento da exportação.'
      : 'Sem rede: estes dados são a cópia deste aparelho e podem não ter tudo (o que foi guardado noutro aparelho e ainda não chegou aqui fica de fora).',
    ...(pendentes ? ['', `Havia ${contar(pendentes, 'alteração', 'alterações')} deste aparelho por enviar ao servidor${origem === 'servidor' ? ', que não entraram nesta exportação' : ''}.`] : []),
    '',
    'O que está neste ficheiro',
    '-------------------------',
    '',
    'dados.json',
    '  Todos os registos da sua conta, em JSON (abre-se num editor de texto).',
    `  - anos: definições de cada ano (${ativas('anos')})`,
    `  - dias: dias marcados (${ativas('dias')})`,
    `  - recibos: dias pagos e valor de cada recibo (${ativas('recibos')})`,
    `  - licencas: licenças (${ativas('licencas')})`,
    `  - pagamentos: pagamentos à parte (${ativas('pagamentos')})`,
    `  - notas e nota_versoes: as notas, com o histórico completo de cada uma (${contar(saida.notas.length, 'nota', 'notas')}, ${contar(saida.nota_versoes.length, 'versão', 'versões')})`,
    `  - anexos: a descrição de cada anexo (nome, tipo, tamanho, a que pertence) e, em "ficheiro_no_zip", onde está o ficheiro`,
    '',
    '  Datas no formato AAAA-MM-DD. Valores em cêntimos (600 = 6,00 €).',
    `  As linhas com "apagado": true foram apagadas na app; ficam aqui para o registo ficar completo${apagadas ? ` (${apagadas})` : ''}.`,
    '',
    'anexos/',
    `  Os ficheiros anexados (${nAnexos}), com o nome original.`,
    '  Se dois anexos tinham o mesmo nome, o segundo leva " (2)" no fim.',
  ];
  if (emFalta.length) {
    linhas.push('', `Não foi possível obter ${contar(emFalta.length, 'anexo', 'anexos')}:`);
    for (const a of emFalta) linhas.push(`  - ${a.nome}`);
    linhas.push('  A lista está também em dados.json, em "anexos_em_falta". Tente exportar outra vez com rede.');
  }
  linhas.push('');
  return linhas.join('\r\n');
}
