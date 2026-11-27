// Lê o Excel de calendário (folhas "2026", "2027", …) para marcações por data.
// Só usa wb.SheetNames e wb.Sheets[nome][endereço].v (formato SheetJS).
import { diasDoMes } from './datas.js';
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

function lerFolha(folha, ano) {
  const marcacoes = [];
  for (let mes = 1; mes <= 12; mes++) {
    const linhaLetras = mes * 2;
    const dias = diasDoMes(ano, mes);
    for (let c = PRIMEIRA_COLUNA; c <= ULTIMA_COLUNA; c++) {
      const dia = Number(valor(folha, c, linhaLetras + 1));
      if (!Number.isInteger(dia) || dia < 1 || dia > dias.length) continue;
      const letra = String(valor(folha, c, linhaLetras) ?? '').trim().toUpperCase();
      const tipo = TIPOS[letra];
      if (tipo) marcacoes.push([dias[dia - 1], tipo]);
    }
  }
  marcacoes.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return marcacoes;
}

export function lerWorkbook(wb) {
  return wb.SheetNames
    .filter((nome) => /^\d{4}$/.test(nome.trim()))
    .map((nome) => {
      const ano = Number(nome.trim());
      return { ano, marcacoes: lerFolha(wb.Sheets[nome] || {}, ano) };
    });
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
