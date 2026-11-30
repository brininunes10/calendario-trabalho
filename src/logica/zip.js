// ZIP em fluxo (fflate): cada ficheiro entra no ZIP logo que chega e o seu buffer pode ser largado.
// Assim a memória fica perto do tamanho do ZIP (e não 3 vezes, como com zipSync sobre tudo junto),
// o que conta no iPhone com muitos anexos. fflate: o módulo (CDN na app, node_modules nos testes).
//
// entradas: iterável (também assíncrono) de { caminho, dados } com dados = texto (comprimido) ou
// Uint8Array (anexo: fotografias e PDF já vêm comprimidos, por isso vão tal como estão).
// Devolve os pedaços do ZIP, por ordem (para new Blob(partes)).
export async function zipEmFluxo(fflate, entradas, partes = []) {
  let falha = null;
  const zip = new fflate.Zip((erro, pedaco) => {
    if (erro) falha = erro;
    else partes.push(pedaco);
  });
  for await (const { caminho, dados } of entradas) {
    if (falha) throw falha;
    const texto = typeof dados === 'string';
    const ficheiro = texto ? new fflate.ZipDeflate(caminho, { level: 6 }) : new fflate.ZipPassThrough(caminho);
    zip.add(ficheiro);
    ficheiro.push(texto ? fflate.strToU8(dados) : dados, true);
  }
  zip.end();
  if (falha) throw falha;
  return partes;
}
