// Lê o Excel de calendário (folhas "2026", "2027", …) para marcações por data.
// Só usa wb.SheetNames e wb.Sheets[nome][endereço].v (formato SheetJS).
import { diasDoMes, dataValida } from './datas.js';
import { totaisAno } from './totais.js';

const TIPOS = { V: 'trabalho', X: 'ferias', L: 'licenca' };
const PRIMEIRA_COLUNA = 1; // B
const ULTIMA_COLUNA = 37; // AL

function letraDaColuna(c) {
  let s = '';
  for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const valor = (folha, c, linha) => folha[`${letraDaColuna(c)}${linha}`]?.v;

const porData = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);

// Marcações de uma folha, para dentro de marcacoes (Map data → tipo; a última folha ganha).
function lerFolha(folha, ano, marcacoes) {
  for (let mes = 1; mes <= 12; mes++) {
    const linhaLetras = mes * 2;
    const dias = diasDoMes(ano, mes);
    for (let c = PRIMEIRA_COLUNA; c <= ULTIMA_COLUNA; c++) {
      const dia = Number(valor(folha, c, linhaLetras + 1));
      if (!Number.isInteger(dia) || dia < 1 || dia > dias.length) continue;
      const letra = String(valor(folha, c, linhaLetras) ?? '').trim().toUpperCase();
      const tipo = TIPOS[letra];
      if (tipo) marcacoes.set(dias[dia - 1], tipo);
    }
  }
}

// Uma entrada por ano: folhas cujo nome dá o mesmo ano ("2026" e " 2026 ") juntam-se.
export function lerWorkbook(wb) {
  const anos = new Map();
  for (const nome of wb.SheetNames) {
    if (!/^\d{4}$/.test(nome.trim())) continue;
    const ano = Number(nome.trim());
    if (!anos.has(ano)) anos.set(ano, new Map());
    lerFolha(wb.Sheets[nome] || {}, ano, anos.get(ano));
  }
  return [...anos].map(([ano, m]) => ({ ano, marcacoes: [...m].sort(porData) }));
}

const TIPOS_IMPORTADOS = new Set(Object.values(TIPOS));

// O que vem do worker valida-se outra vez: só anos (2000–2100), datas do calendário desse ano
// e tipos conhecidos. null se não for uma lista.
export function folhasValidas(folhas) {
  if (!Array.isArray(folhas)) return null;
  return folhas.map((f) => ({
    ano: Number(f?.ano),
    marcacoes: (Array.isArray(f?.marcacoes) ? f.marcacoes : [])
      .filter((m) => Array.isArray(m) && dataValida(m[0]) && TIPOS_IMPORTADOS.has(m[1]) && m[0].startsWith(`${Number(f.ano)}-`))
      .map(([d, t]) => [String(d), String(t)]),
  })).filter((f) => Number.isInteger(f.ano) && f.ano >= 2000 && f.ano <= 2100);
}

export function resumoImportacao({ ano, marcacoes }) {
  const r = { ano, trabalho: 0, ferias: 0, licenca: 0 };
  for (const [, tipo] of marcacoes) r[tipo]++;
  return r;
}

// Antes de gravar: resumo da folha, subsídio do ano com estes dias (regras de totais.js)
// e só os dias cuja marcação guardada é diferente (repetir a importação não grava nada).
// cfg: configuração do ano (a guardada ou a que a pessoa escreveu).
export function prepararImportacao(folha, ctx, cfg, hoje) {
  const marcacoes = new Map(ctx.marcacoes);
  const gravar = [];
  for (const [data, tipo] of folha.marcacoes) {
    if (ctx.marcacoes.get(data) !== tipo) gravar.push([data, tipo]);
    marcacoes.set(data, tipo);
  }
  const anos = new Map(ctx.anos).set(folha.ano, { ...cfg, ano: folha.ano });
  const subsidioCent = totaisAno(folha.ano, { ...ctx, anos, marcacoes }, hoje).subsidioCent;
  return { resumo: resumoImportacao(folha), subsidioCent, gravar };
}
