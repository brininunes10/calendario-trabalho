// Lê o Excel fora da página (Worker de módulo). O SheetJS 0.18.5 tem falhas conhecidas com ficheiros
// maliciosos (poluição de protótipos, CVE-2023-30533; expressão regular lenta, CVE-2024-22363):
// aqui só estragam este worker, que a página termina depois da resposta ou quando o tempo acaba.
// Recebe o ArrayBuffer. Mensagens, por ordem: { pronto } (o worker arrancou), { carregado } (o SheetJS
// chegou) e, no fim, só dados simples: { folhas: [{ ano, marcacoes: [[data, tipo]] }] } ou { erro }.

import { lerWorkbook } from '../logica/importar-excel.js';

// A 0.20.x só existe em cdn.sheetjs.com (pode estar bloqueado); a 0.18.5 do npm tem o mesmo
// workbook (SheetNames e .v das células), que é tudo o que lerWorkbook usa. Versão fixa.
const SHEETJS = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm';

self.onmessage = async (e) => {
  let XLSX;
  try {
    XLSX = await import(SHEETJS);
  } catch {
    self.postMessage({ erro: 'carregar' });
    return;
  }
  // A transferência do SheetJS (só a primeira vez é lenta) conta à parte do tempo de leitura.
  self.postMessage({ carregado: true });
  try {
    const ler = XLSX.read ?? XLSX.default?.read;
    const folhas = lerWorkbook(ler(new Uint8Array(e.data), { type: 'array' }));
    // Cópia em texto: nada do realm do SheetJS sai daqui além de números e cadeias.
    self.postMessage({ folhas: JSON.parse(JSON.stringify(folhas)) });
  } catch {
    self.postMessage({ erro: 'ler' });
  }
};

// Se esta mensagem não chegar antes de um erro, o navegador não corre workers de módulo.
self.postMessage({ pronto: true });
