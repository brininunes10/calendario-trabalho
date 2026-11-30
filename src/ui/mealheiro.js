// Atribuição discreta «Uma app do Mealheiro» (ecrãs de entrada, barra lateral e Definições › Sobre).
// Nunca entra no telemóvel (Mês, Ano, Notas) nem nas exportações.

export const VERSAO_APP = '1.0.0';
export const ENDERECO_MEALHEIRO = 'https://mealheiroapp.pt';

// classe: onde a linha está (para o estilo); o nome acessível diz que abre numa janela nova.
export function atribuicaoMealheiro(classe = '') {
  return `<a class="mealheiro ${classe}" href="${ENDERECO_MEALHEIRO}" target="_blank" rel="noopener"
    aria-label="Uma app do Mealheiro (abre mealheiroapp.pt numa janela nova)"><img src="icones/mealheiro.webp" alt="" width="22" height="22"><span><span class="nb">Uma app do Mealheiro</span> · <span class="nb">mealheiroapp.pt</span></span></a>`;
}
