// Registar (ou alterar) o recibo de um mês: dias pagos, valor opcional e anexo opcional.

import { estado } from '../app.js';
import { caminhoAnexo } from '../dados/local.js';
import { nomeMes, paraCent, euros, MAX_VALOR_CENT } from '../logica/formato.js';
import { abrirFolha, retrato } from './folha.js';
import { reduzirImagem, nomeReduzido, tipoDe, ACCEPT } from './imagem.js';
import { esc } from './util.js';

const valorEscrito = (cent) => (cent == null ? '' : (cent / 100).toFixed(2).replace('.', ','));

export async function abrirRecibo(ano, mes) {
  const [recibos, anexos] = await Promise.all([estado.local.ler('recibos'), estado.local.ler('anexos')]);
  const atual = recibos.find((r) => r.ano === ano && r.mes === mes) ?? null;
  const doRecibo = anexos.filter((a) => a.recibo_ano === ano && a.recibo_mes === mes);

  const form = document.createElement('form');
  form.className = 'recibo-form';
  form.noValidate = true;
  form.innerHTML = `<p class="alerta" role="alert"></p>
    <div class="campo">
      <label for="recibo-dias">Dias pagos</label>
      <input id="recibo-dias" name="dias" type="number" inputmode="numeric" min="0" max="31" step="1" required value="${atual ? atual.dias_pagos : ''}">
    </div>
    <div class="campo">
      <label for="recibo-valor">Valor (opcional)</label>
      <input id="recibo-valor" name="valor" type="text" inputmode="decimal" autocomplete="off" placeholder="0,00 €" value="${valorEscrito(atual?.valor_cent)}">
      <span class="ajuda">O subsídio de alimentação indicado no recibo. Se ficar vazio, conta-se dias pagos × valor diário.</span>
    </div>
    <div class="campo">
      <label for="recibo-anexo">Anexo (opcional)</label>
      <input id="recibo-anexo" name="anexo" type="file" accept="${ACCEPT}" aria-describedby="recibo-anexo-ajuda">
      <span class="ajuda" id="recibo-anexo-ajuda">Fotografia ou PDF, até 10 MB. As fotografias são reduzidas antes de guardar.</span>
      ${doRecibo.length ? `<ul class="anexos-lista">${doRecibo.map((a) => `<li>${esc(a.nome)}</li>`).join('')}</ul>` : ''}
    </div>
    <button type="submit" class="botao">Guardar</button>`;

  const alerta = form.querySelector('.alerta');
  let inicial = retrato(form);
  const folha = abrirFolha(form, {
    sujo: () => retrato(form) !== inicial,
    titulo: `Recibo de ${nomeMes(mes)} de ${ano}`,
    // O resumo foi redesenhado entretanto: o foco volta ao botão do recibo.
    devolverFoco: () => document.querySelector('.resumo .botao-recibo')?.focus({ preventScroll: true }),
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alerta.textContent = '';
    const textoDias = form.dias.value.trim();
    const dias = Number(textoDias);
    if (!/^\d{1,2}$/.test(textoDias) || dias > 31) {
      alerta.textContent = 'Escreva os dias pagos, de 0 a 31.';
      form.dias.focus();
      return;
    }
    const valor = paraCent(form.valor.value);
    if (Number.isNaN(valor)) {
      alerta.textContent = 'Escreva o valor em euros, por exemplo 132,00.';
      form.valor.focus();
      return;
    }
    if (valor > MAX_VALOR_CENT) {
      alerta.textContent = `Escreva um valor até ${euros(MAX_VALOR_CENT)}.`;
      form.valor.focus();
      return;
    }
    const ficheiro = form.anexo.files[0] ?? null;
    const botao = form.querySelector('[type="submit"]');
    const ocupado = (sim) => { botao.setAttribute('aria-busy', String(sim)); botao.disabled = sim; };
    ocupado(true);
    // Tudo o que pode falhar antes de gravar (a sessão, para o caminho do anexo) resolve-se primeiro.
    let opAnexo = null;
    // Só fotografia (reduzida a JPEG) ou PDF, como nas notas.
    let blob = null;
    if (ficheiro) {
      try {
        blob = await reduzirImagem(ficheiro);
      } catch (erro) {
        alerta.textContent = erro.limite || erro.enorme || erro.tipo ? erro.message : 'Não foi possível ler o ficheiro. Escolha outro.';
        form.anexo.focus();
        ocupado(false);
        return;
      }
    }
    try {
      if (blob) {
        const id = crypto.randomUUID();
        const nome = nomeReduzido(ficheiro.name || 'recibo', ficheiro, blob);
        opAnexo = {
          tabela: 'anexos',
          tipo: 'insert',
          ficheiro: blob,
          linha: {
            id, nota_id: null, versao_id: null, recibo_ano: ano, recibo_mes: mes, licenca_id: null, pagamento_id: null,
            caminho: caminhoAnexo(await estado.idPessoa(), id, nome), nome, tipo_mime: blob.type || tipoDe(ficheiro) || 'application/octet-stream', tamanho: blob.size,
          },
        };
      }
    } catch (erro) {
      console.error(erro);
      alerta.textContent = 'Não foi possível preparar o anexo. Nada foi guardado.';
      ocupado(false);
      return;
    }
    try {
      await estado.sync.aplicar({ tabela: 'recibos', tipo: 'upsert', linha: { ano, mes, dias_pagos: dias, valor_cent: valor } });
    } catch (erro) {
      console.error(erro);
      alerta.textContent = 'Não foi possível guardar neste aparelho. Tente outra vez.';
      ocupado(false);
      return;
    }
    if (opAnexo) {
      try {
        await estado.sync.aplicar(opAnexo);
      } catch (erro) {
        console.error(erro);
        alerta.textContent = 'O recibo ficou guardado, mas o anexo não. Junte-o outra vez.';
        form.anexo.value = '';
        inicial = retrato(form); // o recibo ficou guardado: só falta o anexo
        ocupado(false);
        estado.sincronizar();
        return;
      }
    }
    folha.fechar();
    estado.sincronizar();
  });
  return folha;
}
