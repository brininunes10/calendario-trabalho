// Definições (spec 9 e 10): por ano (início, férias, transitadas, valor diário, concelho, Carnaval), Licenças,
// Pagamentos à parte, Importar Excel, Conta (spec 7.1) e Ligação e sessão.

import { estado, garantirAno } from '../app.js';
import { configAno } from '../logica/dias.js';
import { propostaAno } from '../logica/anos.js';
import { diaDaSemana, intervalo, dataValida } from '../logica/datas.js';
import { euros, paraCent, dataLonga, diaEMes, nomeDiaLongo, MAX_VALOR_DIARIO_CENT, MAX_VALOR_CENT } from '../logica/formato.js';
import { prepararImportacao, folhasValidas } from '../logica/importar-excel.js';
import { CONCELHOS, concelho as concelhoPorId } from '../logica/concelhos.js';
import { dataFeriadoMunicipal, feriados } from '../logica/feriados.js';
import { abrirFolha, retrato } from './folha.js';
import { abrirAnexo } from './nota.js';
import { reduzirImagem, nomeReduzido, opAnexo, ACCEPT } from './imagem.js';
import { esc } from './util.js';
import { atribuicaoMealheiro, VERSAO_APP } from './mealheiro.js';
import { CONFIG_PADRAO } from '../../config.js';
import { camposSenhaNova, ligarOlho, validarSenhaNova, mensagemNovaSenha } from './entrar.js';
import { htmlExportar, ligarBlocoExportar, abrirApagarConta } from './conta.js';
import { montarLembretes, lembretesDisponiveis } from './lembretes.js';
import { formatoHoras } from '../logica/horas.js';

// O Excel é lido num Worker (importar-worker.js), criado só depois de escolher o ficheiro;
// o worker carrega o SheetJS da CDN. carregarMs: tempo máximo até o SheetJS chegar; limiteMs: tempo
// máximo de leitura do ficheiro, depois disso (os testes encurtam-nos).
export const opcoesImportacao = { carregarMs: 30000, limiteMs: 20000 };
const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const LIMITE_XLSX = 10 * 1024 * 1024;
const ERRO_GRAVAR = 'Não foi possível guardar neste aparelho. Tente outra vez.';
const ERRO_VALOR_DIARIO = `Escreva um valor diário até ${euros(MAX_VALOR_DIARIO_CENT)}.`;

const SETA = (d) => `<svg viewBox="0 0 18 18" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const dias = (n) => (n === 1 ? '1 dia' : `${n} dias`);
const valorEscrito = (cent) => (cent == null ? '' : (cent / 100).toFixed(2).replace('.', ','));
const inteiro = (s, max) => (/^\d{1,3}$/.test(String(s).trim()) && Number(s) <= max ? Number(s) : null);

// <select> dos 308 concelhos, por distrito/região. Cada opção diz o feriado e o dia nesse ano:
// 'Porto — São João (24 de junho)'. Vazio = sem feriado municipal.
const REGIOES = [...new Set(CONCELHOS.map((c) => c.distrito))];
const nomeRegiao = (d) => (d === 'Açores' ? 'Região Autónoma dos Açores' : d === 'Madeira' ? 'Região Autónoma da Madeira' : `Distrito de ${d}`);
export const textoConcelho = (c, ano) => `${c.nome} — ${c.feriado} (${diaEMes(dataFeriadoMunicipal(c, ano))})`;
function ajudaConcelho(id, ano) {
  const c = concelhoPorId(id);
  if (!c) return 'O feriado municipal do concelho onde trabalha conta como feriado. Sem concelho, não conta nenhum.';
  const data = dataFeriadoMunicipal(c, ano);
  const nota = feriados(ano, { carnaval: false }).has(data) ? ' (já é feriado nacional)' : diaDaSemana(data) >= 5 ? ' (calha ao fim de semana)' : '';
  return `Feriado municipal em ${ano}: ${nomeDiaLongo(diaDaSemana(data)).toLowerCase()}, ${diaEMes(data)} (${c.feriado})${nota}.`;
}
function selectConcelho(id, ano, escolhido, ajuda) {
  const valor = concelhoPorId(escolhido)?.id ?? '';
  return `<select id="${id}" name="concelho"${ajuda ? ` aria-describedby="${ajuda}"` : ''}>
      <option value=""${valor ? '' : ' selected'}>Escolha…</option>
      ${REGIOES.map((r) => `<optgroup label="${esc(nomeRegiao(r))}">${CONCELHOS.filter((c) => c.distrito === r)
    .map((c) => `<option value="${c.id}"${c.id === valor ? ' selected' : ''}>${esc(textoConcelho(c, ano))}</option>`).join('')}</optgroup>`).join('')}
    </select>`;
}

const ocupar = (botoes, sim) => { for (const b of botoes) { b.setAttribute('aria-busy', String(sim)); b.disabled = sim; } };

// '30 de novembro a 4 de dezembro de 2026'
export function periodo(inicio, fim) {
  if (inicio === fim) return dataLonga(inicio);
  return inicio.slice(0, 4) === fim.slice(0, 4) ? `${diaEMes(inicio)} a ${dataLonga(fim)}` : `${dataLonga(inicio)} a ${dataLonga(fim)}`;
}
const diasUteis = (inicio, fim) => intervalo(inicio, fim).filter((d) => diaDaSemana(d) < 5).length;

// foco: 'concelho' leva o foco ao campo do concelho (ligação do Mês).
export function mostrarDefinicoes(el, { ano: anoPedido, foco } = {}) {
  let ano = anoPedido ?? Number(estado.hoje().slice(0, 4));
  el.innerHTML = `<div class="definicoes" data-pronta="não">
    <header class="topo"><h1 tabindex="-1">Definições</h1></header>
    <div class="def-colunas">
      <div class="def-col">
        <section class="def-bloco vidro def-ano" aria-labelledby="def-ano-titulo">
          <div class="def-cabeca">
            <h2 id="def-ano-titulo"></h2>
            <div class="setas">
              <button type="button" aria-label="Ano anterior" data-passo="-1">${SETA('M11 4L6 9l5 5')}</button>
              <button type="button" aria-label="Ano seguinte" data-passo="1">${SETA('M7 4l5 5-5 5')}</button>
            </div>
          </div>
          <form class="def-ano-form" novalidate></form>
        </section>
        <section class="def-bloco vidro" aria-labelledby="def-lic-titulo">
          <div class="def-cabeca"><h2 id="def-lic-titulo">Licenças</h2></div>
          <p class="def-explica">Períodos oficiais, com o comprovativo. Os dias úteis do período contam como Licença.</p>
          <div class="def-lista lista-licencas"></div>
          <button type="button" class="botao-sec def-novo nova-licenca">Nova licença</button>
        </section>
        <section class="def-bloco vidro" aria-labelledby="def-pag-titulo">
          <div class="def-cabeca"><h2 id="def-pag-titulo">Pagamentos à parte</h2></div>
          <p class="def-explica">O que a empresa pagou à parte pelos dias trabalhados durante a licença, com o documento.</p>
          <div class="def-lista lista-pagamentos"></div>
          <button type="button" class="botao-sec def-novo novo-pagamento">Novo pagamento</button>
        </section>
      </div>
      <div class="def-col">
        <section class="def-bloco vidro def-importar" aria-labelledby="def-imp-titulo"></section>
        ${lembretesDisponiveis() ? '<section class="def-bloco vidro def-lembretes" aria-labelledby="def-lemb-titulo"></section>' : ''}
        ${estado.demo ? '' : '<section class="def-bloco vidro def-conta" aria-labelledby="def-conta-titulo"></section>'}
        <section class="def-bloco vidro def-ligacao" aria-labelledby="def-lig-titulo"></section>
        <section class="def-bloco vidro def-sobre" aria-labelledby="def-sobre-titulo"></section>
      </div>
    </div>
  </div>`;
  const raiz = el.querySelector('.definicoes');
  const formAno = raiz.querySelector('.def-ano-form');
  // sujo: o formulário do ano tem alterações por guardar (não se redesenha por cima).
  // aviso: "Guardado." sobrevive ao redesenho que se segue a gravar.
  const estadoAno = { sujo: false, aviso: '' };
  // Vindo de uma ligação do Mês: o campo a focar ('concelho' ou 'horario').
  let focarCampo = { concelho: 'concelho', horario: 'horaEntrada' }[foco] ?? null;
  formAno.addEventListener('input', () => { Object.assign(estadoAno, { sujo: true, aviso: '', avisouPasso: null }); });
  for (const b of raiz.querySelectorAll('.def-ano [data-passo]')) {
    b.addEventListener('click', () => {
      // Alterações por guardar: o primeiro toque avisa, o segundo (na mesma seta) descarta-as.
      if (estadoAno.sujo && estadoAno.avisouPasso !== b.dataset.passo) {
        estadoAno.avisouPasso = b.dataset.passo;
        formAno.querySelector('.alerta').textContent = `Há alterações por guardar em ${ano}. Guarde-as ou toque outra vez na seta para as descartar.`;
        return;
      }
      ano += Number(b.dataset.passo);
      Object.assign(estadoAno, { sujo: false, aviso: '', avisouPasso: null });
      desenhar();
      garantirAno(ano).then(agendar);
    });
  }
  raiz.querySelector('.nova-licenca').addEventListener('click', () => abrirLicenca(null));
  raiz.querySelector('.novo-pagamento').addEventListener('click', () => abrirPagamento(null));
  raiz.querySelector('.lista-licencas').addEventListener('click', (e) => {
    const b = e.target.closest('[data-licenca]');
    if (b) abrirLicenca(b.dataset.licenca);
  });
  raiz.querySelector('.lista-pagamentos').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pagamento]');
    if (b) abrirPagamento(b.dataset.pagamento);
  });
  montarImportar(raiz.querySelector('.def-importar'));
  if (lembretesDisponiveis()) montarLembretes(raiz.querySelector('.def-lembretes'));
  if (!estado.demo) montarConta(raiz.querySelector('.def-conta'));
  montarLigacao(raiz.querySelector('.def-ligacao'));
  montarSobre(raiz.querySelector('.def-sobre'));

  // Redesenha quando os dados mudam (gravar, sincronizar); pára quando o ecrã sai.
  let vez = 0;
  let agendado = false;
  const agendar = () => {
    if (!el.contains(raiz)) { parar(); return; }
    if (agendado) return;
    agendado = true;
    queueMicrotask(() => { agendado = false; desenhar(); });
  };
  const parar = estado.sync.aoMudar(agendar);
  formAno.addEventListener('focusout', () => setTimeout(() => { if (!formAno.contains(document.activeElement)) agendar(); }, 0));
  estado.leitura?.then(agendar);

  async function desenhar() {
    const minha = ++vez;
    const [ctx, anexos] = await Promise.all([estado.ctx(), estado.local.ler('anexos')]);
    if (minha !== vez || !el.contains(raiz)) return;
    raiz.querySelector('#def-ano-titulo').textContent = `Ano de ${ano}`;
    // Nunca por cima do que a pessoa está a escrever: com alterações por guardar ou um campo em
    // edição, o formulário fica como está e é redesenhado quando o foco sair (focusout).
    const aEditar = formAno.contains(document.activeElement) && document.activeElement.matches('input, select, textarea');
    if (formAno.dataset.ano !== String(ano) || !(estadoAno.sujo || aEditar)) desenharAno(formAno, ano, ctx, estadoAno, estado.hoje());
    // Vindo da ligação do Mês: o foco vai uma vez para o campo, no primeiro desenho que chega ao fim.
    if (focarCampo) {
      const campo = formAno.querySelector(`[name="${focarCampo}"]`);
      focarCampo = null;
      campo.scrollIntoView({ block: 'center' });
      campo.focus({ preventScroll: true });
    }
    desenharLicencas(raiz.querySelector('.lista-licencas'), ctx.licencas, anexos);
    desenharPagamentos(raiz.querySelector('.lista-pagamentos'), ctx.pagamentos, ctx.licencas, anexos);
    raiz.dataset.pronta = estado.lido ? 'sim' : 'não';
  }
  // Desenha já com a cópia local (não espera pelo servidor); volta a desenhar se o ano for criado.
  desenhar();
  garantirAno(ano).then(agendar);
}

// ---------------------------------------------------------------------------
// Ano
// ---------------------------------------------------------------------------

function desenharAno(form, ano, ctx, estadoAno, hoje) {
  const linha = ctx.anos.get(ano) ?? null;
  // Sem linha: a proposta a partir do ano anterior (ano futuro: calculada agora, não gravada),
  // ou valores por omissão. Em ambos os casos, a confirmar.
  const proposta = linha ? null : propostaAno(ano, ctx, hoje);
  const v = linha ?? proposta ?? { ...configAno(ano, ctx), ferias_transitadas: 0 };
  const valor = linha ? v.valor_diario_cent : (v.valor_diario_cent || 600);
  const focado = form.contains(document.activeElement) ? document.activeElement.name : null;
  form.dataset.ano = String(ano);
  const aviso = linha ? '' : proposta
    ? `Este ano ainda não tem definições. Estes valores vêm de ${ano - 1} (férias por gozar contadas até hoje). Guarde para os manter.`
    : 'Este ano ainda não tem definições. Confirme os valores e guarde.';
  form.innerHTML = `${aviso ? `<p class="def-aviso">${aviso}</p>` : ''}
    <p class="alerta" role="alert"></p>
    <div class="def-grelha">
      <div class="campo">
        <label for="def-inicio">Data de início</label>
        <input id="def-inicio" name="inicio" type="date" min="${ano}-01-01" max="${ano}-12-31" required value="${esc(v.inicio)}" aria-describedby="def-inicio-ajuda">
        <span class="ajuda" id="def-inicio-ajuda">Os dias antes desta data não contam.</span>
      </div>
      <div class="campo">
        <label for="def-valor">Valor diário</label>
        <input id="def-valor" name="valor" type="text" inputmode="decimal" autocomplete="off" placeholder="6,00" value="${valorEscrito(valor)}" aria-describedby="def-valor-ajuda">
        <span class="ajuda" id="def-valor-ajuda">Subsídio de alimentação por dia, em euros.</span>
      </div>
      <div class="campo">
        <label for="def-ferias">Dias de férias</label>
        <input id="def-ferias" name="ferias" type="number" inputmode="numeric" min="0" max="99" step="1" required value="${v.dias_ferias}" aria-describedby="def-ferias-ajuda">
        <span class="ajuda" id="def-ferias-ajuda">Direito do ano. No primeiro ano, os dias indicados pela empresa.</span>
      </div>
      <div class="campo">
        <label for="def-transitadas">Férias transitadas</label>
        <input id="def-transitadas" name="transitadas" type="number" inputmode="numeric" min="0" max="99" step="1" value="${v.ferias_transitadas}" aria-describedby="def-transitadas-ajuda">
        <span class="ajuda" id="def-transitadas-ajuda">Por gozar do ano anterior. Usar até 30 de abril.</span>
      </div>
    </div>
    <fieldset class="campo def-horario" aria-describedby="def-horario-ajuda">
      <legend>Horário normal</legend>
      <div class="def-grelha">
        <div class="campo"><label for="def-hora-entrada">Entrada</label><input id="def-hora-entrada" name="horaEntrada" type="time" value="${esc((v.hora_entrada ?? '').slice(0, 5))}"></div>
        <div class="campo"><label for="def-hora-saida">Saída</label><input id="def-hora-saida" name="horaSaida" type="time" value="${esc((v.hora_saida ?? '').slice(0, 5))}"></div>
        <div class="campo def-almoco"><label for="def-almoco">Almoço</label><select id="def-almoco" name="almoco">
          <option value="">—</option>${[30, 45, 60, 75, 90, 105, 120, 150, 180].map((m) => `<option value="${m}"${m === v.almoco_min ? ' selected' : ''}>${formatoHoras(m)}</option>`).join('')}
        </select></div>
      </div>
      <span class="ajuda" id="def-horario-ajuda">Para o banco de horas: as notas com horas comparam-se com este horário (vazio, não se conta). O almoço é o tempo que já vem escrito na nota «Trabalho no almoço».</span>
    </fieldset>
    <div class="campo">
      <label for="def-concelho">Concelho (feriado municipal)</label>
      ${selectConcelho('def-concelho', ano, v.concelho, 'def-concelho-ajuda')}
      <span class="ajuda" id="def-concelho-ajuda">${esc(ajudaConcelho(v.concelho, ano))}</span>
    </div>
    <label class="caixa"><input type="checkbox" name="carnaval"${v.carnaval ? ' checked' : ''}>Contar o Carnaval como feriado (tolerância de ponto)</label>
    <div class="def-guardar">
      <button type="submit" class="botao" name="guardar">Guardar</button>
      <p class="def-estado" role="status"></p>
    </div>`;
  form.querySelector('.def-estado').textContent = estadoAno.aviso;
  // No iPhone o nome longo fica cortado no campo: a ajuda diz o feriado e o dia por extenso.
  form.elements.concelho.addEventListener('change', () => {
    form.querySelector('#def-concelho-ajuda').textContent = ajudaConcelho(form.elements.concelho.value, ano);
  });
  if (focado) form.elements[focado]?.focus({ preventScroll: true });

  const alerta = form.querySelector('.alerta');
  const estadoTexto = form.querySelector('.def-estado');
  form.onsubmit = async (e) => {
    e.preventDefault();
    alerta.textContent = '';
    estadoTexto.textContent = '';
    const f = form.elements;
    const falha = (texto, campo) => { alerta.textContent = texto; campo.focus(); };
    if (!dataValida(f.inicio.value)) return falha('Escolha a data de início.', f.inicio);
    if (f.inicio.value.slice(0, 4) !== String(ano)) return falha(`A data de início tem de ser em ${ano}.`, f.inicio);
    const diasFerias = inteiro(f.ferias.value, 99);
    if (diasFerias == null) return falha('Escreva os dias de férias, de 0 a 99.', f.ferias);
    const transitadas = f.transitadas.value.trim() === '' ? 0 : inteiro(f.transitadas.value, 99);
    if (transitadas == null) return falha('Escreva as férias transitadas, de 0 a 99.', f.transitadas);
    const cent = paraCent(f.valor.value);
    if (cent == null || Number.isNaN(cent)) return falha('Escreva o valor diário em euros, por exemplo 6,00.', f.valor);
    if (cent > MAX_VALOR_DIARIO_CENT) return falha(ERRO_VALOR_DIARIO, f.valor);
    const horaEntrada = f.horaEntrada.value || null;
    const horaSaida = f.horaSaida.value || null;
    if (!horaEntrada !== !horaSaida) return falha('Escreva a hora de entrada e a de saída, ou deixe as duas vazias.', horaEntrada ? f.horaSaida : f.horaEntrada);
    if (horaEntrada && horaSaida <= horaEntrada) return falha('A hora de saída tem de ser depois da de entrada.', f.horaSaida);
    const botao = form.querySelector('[type="submit"]');
    ocupar([botao], true);
    try {
      await estado.sync.aplicar({
        tabela: 'anos',
        tipo: 'upsert',
        linha: { ano, inicio: f.inicio.value, dias_ferias: diasFerias, ferias_transitadas: transitadas, valor_diario_cent: cent, carnaval: f.carnaval.checked, concelho: f.concelho.value || null, hora_entrada: horaEntrada, hora_saida: horaSaida, almoco_min: Number(f.almoco.value) || null },
      });
    } catch (erro) {
      console.error(erro);
      alerta.textContent = ERRO_GRAVAR;
      ocupar([botao], false);
      return;
    }
    // O redesenho (aoMudar) vem a seguir: leva o aviso e o foco no Guardar.
    Object.assign(estadoAno, { sujo: false, aviso: 'Guardado.' });
    estadoTexto.textContent = 'Guardado.';
    ocupar([botao], false);
    botao.focus({ preventScroll: true });
    estado.sincronizar();
  };
}

// ---------------------------------------------------------------------------
// Listas
// ---------------------------------------------------------------------------

const contarAnexos = (n, um, varios) => (n ? (n === 1 ? `1 ${um}` : `${n} ${varios}`) : '');

function desenharLicencas(caixa, licencas, anexos) {
  const lista = [...licencas].sort((a, b) => (a.inicio < b.inicio ? 1 : -1));
  const focado = caixa.contains(document.activeElement) ? document.activeElement.dataset.licenca : null;
  caixa.innerHTML = lista.length ? lista.map((l) => {
    const n = anexos.filter((a) => a.licenca_id === l.id).length;
    const meta = [periodo(l.inicio, l.fim), `${dias(diasUteis(l.inicio, l.fim))} úteis`, contarAnexos(n, 'comprovativo', 'comprovativos')].filter(Boolean);
    return `<button type="button" class="def-item" data-licenca="${esc(l.id)}">
      <span class="def-item-titulo">${esc(l.descricao || 'Licença')}</span>
      <span class="def-item-meta">${esc(meta.join(' · '))}</span></button>`;
  }).join('') : '<p class="vazio-texto">Sem licenças registadas.</p>';
  if (focado) caixa.querySelector(`[data-licenca="${CSS.escape(focado)}"]`)?.focus({ preventScroll: true });
}

function desenharPagamentos(caixa, pagamentos, licencas, anexos) {
  const lista = [...pagamentos].sort((a, b) => (a.data < b.data ? 1 : -1));
  const focado = caixa.contains(document.activeElement) ? document.activeElement.dataset.pagamento : null;
  caixa.innerHTML = lista.length ? lista.map((p) => {
    const n = anexos.filter((a) => a.pagamento_id === p.id).length;
    const l = licencas.find((x) => x.id === p.licenca_id);
    const meta = [dataLonga(p.data), dias(p.dias), l && `licença de ${periodo(l.inicio, l.fim)}`, contarAnexos(n, 'documento', 'documentos')].filter(Boolean);
    return `<button type="button" class="def-item" data-pagamento="${esc(p.id)}">
      <span class="def-item-titulo"><span>${esc(p.descricao || 'Pagamento')}</span><b>${euros(p.valor_cent)}</b></span>
      <span class="def-item-meta">${esc(meta.join(' · '))}</span></button>`;
  }).join('') : '<p class="vazio-texto">Sem pagamentos registados.</p>';
  if (focado) caixa.querySelector(`[data-pagamento="${CSS.escape(focado)}"]`)?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------------------
// Documento (comprovativo da licença, documento do pagamento): só fotografia ou PDF.
// ---------------------------------------------------------------------------

function campoDocumento(id, rotulo, existentes) {
  const html = `<div class="campo def-documento">
      <span class="def-doc-titulo">${rotulo}</span>
      ${existentes.length ? `<ul class="def-anexos">${existentes.map((a) => `<li><button type="button" class="ligacao" data-ver="${esc(a.id)}">${esc(a.nome)}</button></li>`).join('')}</ul>` : ''}
      <span class="def-preparado" aria-live="polite"></span>
      <label class="botao-sec juntar">Juntar ${rotulo.toLowerCase()}<input id="${id}" name="documento" type="file" accept="${ACCEPT}" aria-describedby="${id}-ajuda"></label>
      <span class="ajuda" id="${id}-ajuda">Fotografia ou PDF, até 10 MB. As fotografias são reduzidas antes de guardar.</span>
    </div>`;
  function ligar(form, alerta) {
    const input = form.querySelector(`#${id}`);
    const preparado = form.querySelector('.def-preparado');
    let pronto = Promise.resolve(null);
    form.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ver]');
      const a = b && existentes.find((x) => x.id === b.dataset.ver);
      if (a) abrirAnexo(a);
    });
    input.addEventListener('change', () => {
      const f = input.files[0];
      alerta.textContent = '';
      preparado.textContent = f ? 'A preparar…' : '';
      pronto = !f ? Promise.resolve(null) : reduzirImagem(f).then((blob) => {
        const nome = nomeReduzido(f.name || 'documento', f, blob);
        preparado.textContent = `${nome} · novo`;
        return { blob, nome, original: f };
      }).catch((erro) => {
        preparado.textContent = '';
        input.value = '';
        alerta.textContent = erro.limite || erro.enorme || erro.tipo ? erro.message : 'Não foi possível ler o ficheiro. Escolha outro.';
        return null;
      });
    });
    return { obter: () => pronto };
  }
  return { html, ligar };
}

// Grava a linha e, se houver, o documento. O caminho do anexo precisa da sessão: resolve-se antes.
// Devolve '' ou o texto do erro.
async function gravarComDocumento(op, doc, ligacao) {
  let anexo = null;
  try {
    if (doc) anexo = opAnexo({ quem: await estado.idPessoa(), ...doc, ligacao });
  } catch (erro) {
    console.error(erro);
    return 'Não foi possível preparar o documento. Nada foi guardado.';
  }
  try {
    await estado.sync.aplicar(op);
  } catch (erro) {
    console.error(erro);
    return ERRO_GRAVAR;
  }
  if (anexo) {
    try {
      await estado.sync.aplicar(anexo);
    } catch (erro) {
      console.error(erro);
      return 'parcial';
    }
  }
  return '';
}

// Apagar com confirmação dentro da folha (apagar = marcar; os anexos ficam no registo).
function confirmarApagar(form, { rotulo, pergunta, aoConfirmar }) {
  const zona = form.querySelector('.def-apagar');
  zona.innerHTML = `<button type="button" class="ligacao perigo apagar">${rotulo}</button>`;
  zona.querySelector('.apagar').addEventListener('click', () => {
    zona.innerHTML = `<p class="def-pergunta">${pergunta}</p>
      <div class="def-sim-nao"><button type="button" class="botao-sec perigo sim">Sim, apagar</button><button type="button" class="botao-sec nao">Cancelar</button></div>`;
    zona.querySelector('.sim').focus();
    zona.querySelector('.nao').addEventListener('click', () => {
      confirmarApagar(form, { rotulo, pergunta, aoConfirmar });
      form.querySelector('.def-apagar .apagar').focus();
    });
    zona.querySelector('.sim').addEventListener('click', aoConfirmar);
  });
}

// ---------------------------------------------------------------------------
// Licença
// ---------------------------------------------------------------------------

async function abrirLicenca(id) {
  const [licencas, anexos] = await Promise.all([estado.local.ler('licencas'), estado.local.ler('anexos')]);
  const atual = id ? licencas.find((l) => l.id === id) ?? null : null;
  const licId = atual?.id ?? crypto.randomUUID();
  const doc = campoDocumento('lic-doc', 'Comprovativo', anexos.filter((a) => a.licenca_id === licId));
  const form = document.createElement('form');
  form.className = 'def-form';
  form.noValidate = true;
  form.innerHTML = `<p class="alerta" role="alert"></p>
    <div class="def-par">
      <div class="campo"><label for="lic-inicio">Início</label><input id="lic-inicio" name="inicio" type="date" required value="${esc(atual?.inicio ?? '')}"></div>
      <div class="campo"><label for="lic-fim">Fim</label><input id="lic-fim" name="fim" type="date" required value="${esc(atual?.fim ?? '')}"></div>
    </div>
    <div class="campo"><label for="lic-descricao">Descrição</label><input id="lic-descricao" name="descricao" type="text" maxlength="200" autocomplete="off" value="${esc(atual?.descricao ?? '')}"></div>
    ${doc.html}
    <button type="submit" class="botao">Guardar</button>
    <div class="def-apagar"></div>`;
  const alerta = form.querySelector('.alerta');
  const documento = doc.ligar(form, alerta);
  let inicial = retrato(form);
  const folha = abrirFolha(form, {
    sujo: () => retrato(form) !== inicial,
    titulo: atual ? `Licença de ${periodo(atual.inicio, atual.fim)}` : 'Nova licença',
    devolverFoco: () => (document.querySelector(`[data-licenca="${CSS.escape(licId)}"]`) ?? document.querySelector('.nova-licenca'))?.focus({ preventScroll: true }),
  });
  const botoes = () => [...form.querySelectorAll('button')];

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alerta.textContent = '';
    const f = form.elements;
    if (!dataValida(f.inicio.value)) { alerta.textContent = 'Escolha o início da licença.'; f.inicio.focus(); return; }
    if (!dataValida(f.fim.value)) { alerta.textContent = 'Escolha o fim da licença.'; f.fim.focus(); return; }
    if (f.fim.value < f.inicio.value) { alerta.textContent = 'O fim não pode ser antes do início.'; f.fim.focus(); return; }
    ocupar(botoes(), true);
    const d = await documento.obter();
    if (alerta.textContent) { ocupar(botoes(), false); return; }
    const erro = await gravarComDocumento(
      { tabela: 'licencas', tipo: 'upsert', linha: { id: licId, inicio: f.inicio.value, fim: f.fim.value, descricao: f.descricao.value.trim() } },
      d, { licenca_id: licId },
    );
    if (erro === 'parcial') { alerta.textContent = 'A licença ficou guardada; o comprovativo não. Junte-o outra vez.'; f.documento.value = ''; inicial = retrato(form); }
    else if (erro) alerta.textContent = erro;
    ocupar(botoes(), false);
    if (!erro) folha.fechar();
    if (erro !== ERRO_GRAVAR) estado.sincronizar();
  });

  if (atual) {
    confirmarApagar(form, {
      rotulo: 'Apagar licença',
      pergunta: 'Apagar esta licença? Os dias úteis do período deixam de contar como Licença. O comprovativo fica no registo.',
      aoConfirmar: async () => {
        ocupar(botoes(), true);
        try {
          await estado.sync.aplicar({ tabela: 'licencas', tipo: 'delete', linha: { id: licId } });
        } catch (erro) {
          console.error(erro);
          alerta.textContent = ERRO_GRAVAR;
          ocupar(botoes(), false);
          return;
        }
        folha.fechar();
        estado.sincronizar();
      },
    });
  }
  return folha;
}

// ---------------------------------------------------------------------------
// Pagamento à parte
// ---------------------------------------------------------------------------

async function abrirPagamento(id) {
  const [pagamentos, licencas, anexos] = await Promise.all(['pagamentos', 'licencas', 'anexos'].map((t) => estado.local.ler(t)));
  const atual = id ? pagamentos.find((p) => p.id === id) ?? null : null;
  const pagId = atual?.id ?? crypto.randomUUID();
  const doc = campoDocumento('pag-doc', 'Documento', anexos.filter((a) => a.pagamento_id === pagId));
  const opcoes = [...licencas].sort((a, b) => (a.inicio < b.inicio ? 1 : -1))
    .map((l) => `<option value="${esc(l.id)}"${atual?.licenca_id === l.id ? ' selected' : ''}>${esc(`${l.descricao || 'Licença'} · ${periodo(l.inicio, l.fim)}`)}</option>`).join('');
  const form = document.createElement('form');
  form.className = 'def-form';
  form.noValidate = true;
  form.innerHTML = `<p class="alerta" role="alert"></p>
    <div class="campo"><label for="pag-data">Data</label><input id="pag-data" name="data" type="date" required value="${esc(atual?.data ?? estado.hoje())}"></div>
    <div class="campo"><label for="pag-descricao">Descrição</label><input id="pag-descricao" name="descricao" type="text" maxlength="200" autocomplete="off" value="${esc(atual?.descricao ?? '')}"></div>
    <div class="def-par">
      <div class="campo"><label for="pag-dias">Dias</label><input id="pag-dias" name="dias" type="number" inputmode="numeric" min="0" max="366" step="1" required value="${atual?.dias ?? ''}"></div>
      <div class="campo"><label for="pag-valor">Valor</label><input id="pag-valor" name="valor" type="text" inputmode="decimal" autocomplete="off" placeholder="0,00 €" required value="${valorEscrito(atual?.valor_cent)}"></div>
    </div>
    <div class="campo"><label for="pag-licenca">Licença</label><select id="pag-licenca" name="licenca"><option value="">Nenhuma</option>${opcoes}</select></div>
    ${doc.html}
    <button type="submit" class="botao">Guardar</button>
    <div class="def-apagar"></div>`;
  const alerta = form.querySelector('.alerta');
  const documento = doc.ligar(form, alerta);
  let inicial = retrato(form);
  const folha = abrirFolha(form, {
    sujo: () => retrato(form) !== inicial,
    titulo: atual ? `Pagamento de ${dataLonga(atual.data)}` : 'Novo pagamento',
    devolverFoco: () => (document.querySelector(`[data-pagamento="${CSS.escape(pagId)}"]`) ?? document.querySelector('.novo-pagamento'))?.focus({ preventScroll: true }),
  });
  const botoes = () => [...form.querySelectorAll('button')];

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alerta.textContent = '';
    const f = form.elements;
    if (!dataValida(f.data.value)) { alerta.textContent = 'Escolha a data do pagamento.'; f.data.focus(); return; }
    const n = inteiro(f.dias.value, 366);
    if (n == null) { alerta.textContent = 'Escreva os dias pagos, de 0 a 366.'; f.dias.focus(); return; }
    const cent = paraCent(f.valor.value);
    if (cent == null || Number.isNaN(cent)) { alerta.textContent = 'Escreva o valor em euros, por exemplo 18,00.'; f.valor.focus(); return; }
    if (cent > MAX_VALOR_CENT) { alerta.textContent = `Escreva um valor até ${euros(MAX_VALOR_CENT)}.`; f.valor.focus(); return; }
    ocupar(botoes(), true);
    const d = await documento.obter();
    if (alerta.textContent) { ocupar(botoes(), false); return; }
    const erro = await gravarComDocumento(
      { tabela: 'pagamentos', tipo: 'upsert', linha: { id: pagId, data: f.data.value, descricao: f.descricao.value.trim(), dias: n, valor_cent: cent, licenca_id: f.licenca.value || null } },
      d, { pagamento_id: pagId },
    );
    if (erro === 'parcial') { alerta.textContent = 'O pagamento ficou guardado; o documento não. Junte-o outra vez.'; f.documento.value = ''; inicial = retrato(form); }
    else if (erro) alerta.textContent = erro;
    ocupar(botoes(), false);
    if (!erro) folha.fechar();
    if (erro !== ERRO_GRAVAR) estado.sincronizar();
  });

  if (atual) {
    confirmarApagar(form, {
      rotulo: 'Apagar pagamento',
      pergunta: 'Apagar este pagamento? O documento fica no registo.',
      aoConfirmar: async () => {
        ocupar(botoes(), true);
        try {
          await estado.sync.aplicar({ tabela: 'pagamentos', tipo: 'delete', linha: { id: pagId } });
        } catch (erro) {
          console.error(erro);
          alerta.textContent = ERRO_GRAVAR;
          ocupar(botoes(), false);
          return;
        }
        folha.fechar();
        estado.sincronizar();
      },
    });
  }
  return folha;
}

// ---------------------------------------------------------------------------
// Importar Excel
// ---------------------------------------------------------------------------

const claro = (texto) => Object.assign(new Error(texto), { claro: true });

const ERRO_CARREGAR = 'Não foi possível carregar o leitor de Excel. Confirme a ligação à internet e tente outra vez.';

// Lê o ficheiro num Worker novo e termina-o depois da resposta. Dois prazos: carregarMs até o
// SheetJS chegar da CDN (a rede é que está lenta, não o ficheiro) e limiteMs para ler o ficheiro.
function lerNoWorker(buffer) {
  return new Promise((ok, ko) => {
    const naoSuporta = () => claro('Este navegador não consegue ler o Excel aqui. Experimente noutro navegador.');
    let w;
    try {
      w = new Worker(new URL('./importar-worker.js', import.meta.url), { type: 'module' });
    } catch (erro) {
      console.error(erro);
      ko(naoSuporta());
      return;
    }
    let acabou = false;
    let arrancou = false;
    let relogio;
    const fim = (fn, v) => { if (acabou) return; acabou = true; clearTimeout(relogio); w.terminate(); fn(v); };
    const prazo = (ms, texto) => { clearTimeout(relogio); relogio = setTimeout(() => fim(ko, claro(texto)), ms); };
    prazo(opcoesImportacao.carregarMs, 'Não foi possível ler o ficheiro a tempo. Confirme a ligação à internet e tente outra vez.');
    w.onmessage = (e) => {
      const r = e.data ?? {};
      if (r.pronto) { arrancou = true; return; }
      if (r.carregado) { prazo(opcoesImportacao.limiteMs, 'O ficheiro demorou demasiado a ler.'); return; }
      if (r.erro === 'carregar') fim(ko, claro(ERRO_CARREGAR));
      else if (r.erro) fim(ko, claro('Não foi possível ler este ficheiro. Escolha o Excel do calendário (.xlsx).'));
      else {
        const folhas = folhasValidas(r.folhas);
        fim(folhas ? ok : ko, folhas ?? claro('Não foi possível ler este ficheiro.'));
      }
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      // Erro antes da primeira mensagem: o worker de módulo nem chegou a correr.
      fim(ko, arrancou ? claro(ERRO_CARREGAR) : naoSuporta());
    };
    w.postMessage(buffer, [buffer]);
  });
}

function montarImportar(caixa) {
  caixa.innerHTML = `<div class="def-cabeca"><h2 id="def-imp-titulo">Importar Excel</h2></div>
    <p class="def-explica">Lê, neste aparelho, as folhas com o nome de um ano (2026, 2027…). Em cada dia: V = trabalho, X = férias, L = licença.
      Antes de guardar, mostra um resumo para confirmar. Pode importar o mesmo ficheiro outra vez sem duplicar dias.</p>
    <p class="alerta" role="alert"></p>
    <label class="botao-sec juntar def-escolher">Escolher ficheiro do Excel<input type="file" accept=".xlsx,${TIPO_XLSX}"></label>
    <div class="importar-previa"></div>
    <p class="def-estado" role="status"></p>`;
  const alerta = caixa.querySelector('.alerta');
  const estadoTexto = caixa.querySelector('.def-estado');
  const input = caixa.querySelector('input[type="file"]');
  const escolher = caixa.querySelector('.def-escolher');
  const previa = caixa.querySelector('.importar-previa');
  let folhas = [];

  const limpar = () => { folhas = []; previa.innerHTML = ''; input.value = ''; };

  // O resumo de um ano novo acompanha os valores escritos (o concelho também: muda os dias úteis). Só a resposta da última tecla conta
  // (estado.ctx() é assíncrono: uma resposta antiga não pode escrever por cima de uma nova).
  let geracao = 0;
  previa.addEventListener('input', async (e) => {
    const bloco = e.target.closest('.importar-ano');
    const folha = bloco && folhas.find((x) => x.ano === Number(bloco.dataset.ano));
    if (!folha) return;
    const minha = ++geracao;
    const c = await estado.ctx();
    if (minha !== geracao || !bloco.isConnected) return;
    const { cfg, erro } = configDe(c, folha.ano, bloco);
    const p = prepararImportacao(folha, c, erro ? { ...cfg, valor_diario_cent: 0 } : cfg, estado.hoje());
    bloco.querySelector('.importar-resumo').textContent = textoResumo(p.resumo, erro ? null : p.subsidioCent);
  });

  input.addEventListener('change', async () => {
    const f = input.files[0];
    alerta.textContent = '';
    estadoTexto.textContent = '';
    previa.innerHTML = '';
    if (!f) return;
    if (f.size > LIMITE_XLSX) { alerta.textContent = 'O ficheiro tem mais de 10 MB, demasiado para ser o calendário. Escolha o Excel do calendário (.xlsx).'; input.value = ''; return; }
    escolher.setAttribute('aria-busy', 'true');
    estadoTexto.textContent = 'A ler o ficheiro…';
    try {
      folhas = (await lerNoWorker(await f.arrayBuffer())).filter((x) => x.marcacoes.length);
      estadoTexto.textContent = '';
      if (!folhas.length) {
        alerta.textContent = 'O ficheiro não tem folhas com o nome de um ano (2026, 2027…) com dias marcados.';
        limpar();
        return;
      }
      await desenharPrevia();
    } catch (erro) {
      estadoTexto.textContent = '';
      alerta.textContent = erro.claro ? erro.message : 'Não foi possível ler este ficheiro.';
      limpar();
    } finally {
      escolher.setAttribute('aria-busy', 'false');
    }
  });

  // Configuração de cada ano: a guardada, ou a escrita nos campos (anos sem linha).
  function configDe(ctx, ano, bloco) {
    const linha = ctx.anos.get(ano);
    if (linha) return { cfg: linha, nova: false };
    const base = propostaAno(ano, ctx, estado.hoje()) ?? { ...configAno(ano, ctx), ferias_transitadas: 0 };
    if (!bloco) return { cfg: { ...base, valor_diario_cent: base.valor_diario_cent || 600 }, nova: true };
    const f = bloco.querySelector.bind(bloco);
    const inicio = f('[name="inicio"]').value;
    const ferias = inteiro(f('[name="ferias"]').value, 99);
    const cent = paraCent(f('[name="valor"]').value);
    const concelho = f('[name="concelho"]').value || null;
    return {
      cfg: { ...base, ano, inicio, dias_ferias: ferias, valor_diario_cent: cent, concelho },
      nova: true,
      erro: !dataValida(inicio) || inicio.slice(0, 4) !== String(ano) ? ['inicio', `Escolha a data de início, em ${ano}.`]
        : ferias == null ? ['ferias', 'Escreva os dias de férias, de 0 a 99.']
          : cent == null || Number.isNaN(cent) ? ['valor', 'Escreva o valor diário em euros, por exemplo 6,00.']
            : cent > MAX_VALOR_DIARIO_CENT ? ['valor', ERRO_VALOR_DIARIO] : null,
    };
  }

  const textoResumo = (r, cent) => `${r.ano}: ${r.trabalho === 1 ? '1 dia' : `${r.trabalho} dias`} de trabalho, ${r.ferias} de férias, ${r.licenca} de licença · subsídio ${cent == null ? '—' : euros(cent)}`;

  async function desenharPrevia() {
    const ctx = await estado.ctx();
    const hoje = estado.hoje();
    previa.innerHTML = `<p class="def-explica">Confirme antes de guardar:</p>${folhas.map((folha) => {
      const { cfg, nova } = configDe(ctx, folha.ano, null);
      const p = prepararImportacao(folha, ctx, cfg, hoje);
      const k = `imp-${folha.ano}`;
      return `<div class="importar-ano" data-ano="${folha.ano}">
        <p class="importar-resumo">${esc(textoResumo(p.resumo, p.subsidioCent))}</p>
        ${nova ? `<p class="ajuda">${folha.ano} ainda não tem definições:</p>
        <div class="def-grelha">
          <div class="campo"><label for="${k}-inicio">Data de início</label><input id="${k}-inicio" name="inicio" type="date" min="${folha.ano}-01-01" max="${folha.ano}-12-31" value="${esc(cfg.inicio)}"></div>
          <div class="campo"><label for="${k}-ferias">Dias de férias</label><input id="${k}-ferias" name="ferias" type="number" inputmode="numeric" min="0" max="99" step="1" value="${cfg.dias_ferias}"></div>
          <div class="campo"><label for="${k}-valor">Valor diário</label><input id="${k}-valor" name="valor" type="text" inputmode="decimal" autocomplete="off" value="${valorEscrito(cfg.valor_diario_cent)}"></div>
        </div>
        <div class="campo"><label for="${k}-concelho">Concelho (feriado municipal)</label>${selectConcelho(`${k}-concelho`, folha.ano, cfg.concelho)}</div>` : ''}
      </div>`;
    }).join('')}
      <div class="def-sim-nao"><button type="button" class="botao confirmar">${folhas.length === 1 ? 'Importar' : `Importar ${folhas.length} anos`}</button><button type="button" class="botao-sec cancelar">Cancelar</button></div>`;

    previa.querySelector('.cancelar').addEventListener('click', () => { limpar(); escolher.querySelector('input').focus(); });
    previa.querySelector('.confirmar').addEventListener('click', confirmar);
    previa.querySelector('.confirmar').focus({ preventScroll: true });
  }

  async function confirmar() {
    alerta.textContent = '';
    const botoes = [...previa.querySelectorAll('button')];
    if (botoes[0]?.disabled) return;
    // Ocupados antes do primeiro await: dois toques seguidos não importam duas vezes.
    // Qualquer erro (ler a cópia local, preparar) liberta-os no finally.
    ocupar(botoes, true);
    try {
      const ops = [];
      let n = 0;
      try {
        const ctx = await estado.ctx();
        for (const folha of folhas) {
          const bloco = previa.querySelector(`.importar-ano[data-ano="${folha.ano}"]`);
          const { cfg, nova, erro } = configDe(ctx, folha.ano, bloco);
          if (erro) {
            alerta.textContent = `${folha.ano}: ${erro[1].charAt(0).toLowerCase()}${erro[1].slice(1)}`;
            ocupar(botoes, false);
            bloco.querySelector(`[name="${erro[0]}"]`).focus();
            return;
          }
          if (nova) {
            ops.push({
              tabela: 'anos',
              tipo: 'upsert',
              linha: { ano: folha.ano, inicio: cfg.inicio, dias_ferias: cfg.dias_ferias, ferias_transitadas: cfg.ferias_transitadas, valor_diario_cent: cfg.valor_diario_cent, carnaval: cfg.carnaval, concelho: cfg.concelho ?? null, hora_entrada: cfg.hora_entrada ?? null, hora_saida: cfg.hora_saida ?? null, almoco_min: cfg.almoco_min ?? null },
            });
          }
          for (const [data, tipo] of prepararImportacao(folha, ctx, cfg, estado.hoje()).gravar) {
            ops.push({ tabela: 'dias', tipo: 'upsert', linha: { data, tipo, meio: false } });
            n++;
          }
        }
      } catch (erro) {
        console.error(erro);
        alerta.textContent = 'Não foi possível preparar a importação. Nada foi guardado. Tente outra vez.';
        return;
      }
      if (!ops.length) {
        limpar();
        estadoTexto.textContent = 'Nada a mudar: o calendário já tem estes dias.';
        return;
      }
      try {
        await estado.sync.aplicarVarias(ops);
      } catch (erro) {
        console.error(erro);
        // Cada linha vai na sua transação: o que ficou, ficou; importar outra vez completa o resto.
        alerta.textContent = 'A importação não terminou. Escolha o ficheiro outra vez para completar (não duplica).';
        return;
      }
      limpar();
      const feito = n ? `Importação feita: ${n === 1 ? '1 dia guardado' : `${n} dias guardados`}.` : 'Importação feita: só as definições do ano.';
      estadoTexto.innerHTML = `<span class="visto-ok" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>${esc(feito)}`;
      escolher.querySelector('input').focus({ preventScroll: true });
      estado.sincronizar();
    } finally {
      ocupar(botoes, false);
    }
  }
}

// ---------------------------------------------------------------------------
// Conta: e-mail da sessão, mudar a palavra-passe (precisa de rede), exportar os dados (com ou sem
// rede) e apagar a conta (precisa de rede; ui/conta.js)
// ---------------------------------------------------------------------------

function montarConta(caixa) {
  caixa.innerHTML = `<div class="def-cabeca"><h2 id="def-conta-titulo">Conta</h2></div>
    <dl class="def-dados"><div><dt>E-mail</dt><dd class="def-email">—</dd></div></dl>
    <p class="def-explica def-sem-rede" hidden>Sem rede. Para mudar a palavra-passe ou apagar a conta, é preciso ligação.</p>
    <p class="def-estado def-conta-estado" role="status"></p>
    <button type="button" class="botao-sec mudar-senha" aria-expanded="false" aria-controls="def-senha-form">Mudar palavra-passe</button>
    <form class="def-senha-form" id="def-senha-form" novalidate hidden>
      <p class="alerta" role="alert"></p>
      <input class="so-gestor" type="email" name="username" autocomplete="username" readonly tabindex="-1" aria-hidden="true">
      ${camposSenhaNova('def-senha', 'Nova palavra-passe')}
      <div class="def-sim-nao">
        <button type="submit" class="botao guardar-senha" aria-label="Guardar palavra-passe">Guardar</button>
        <button type="button" class="botao-sec cancelar-senha">Cancelar</button>
      </div>
    </form>
    <div class="def-conta-dados" role="group" aria-labelledby="def-dados-titulo">
      <h3 id="def-dados-titulo">Os seus dados</h3>
      <p class="def-explica">Um ficheiro ZIP com tudo o que guardou: dias, recibos, licenças, pagamentos, notas com o histórico e anexos.</p>
      ${htmlExportar()}
      <button type="button" class="botao-sec perigo apagar-conta">Apagar a minha conta</button>
    </div>`;
  const botao = caixa.querySelector('.mudar-senha');
  const form = caixa.querySelector('form');
  const alerta = form.querySelector('.alerta');
  const estadoTexto = caixa.querySelector('.def-conta-estado');
  const semRedeTexto = caixa.querySelector('.def-sem-rede');
  const nova = form.querySelector('#def-senha-nova');
  const conf = form.querySelector('#def-senha-confirmar');
  const guardar = form.querySelector('.guardar-senha');
  const auth = estado.remoto?.cliente?.auth;
  const apagar = caixa.querySelector('.apagar-conta');
  ligarOlho(form);
  ligarBlocoExportar(caixa.querySelector('.def-conta-dados'));
  apagar.addEventListener('click', () => { abrirApagarConta().catch((erro) => console.error(erro)); });

  auth?.getSession?.().then(({ data }) => {
    const email = data?.session?.user?.email;
    if (!email || !caixa.isConnected) return;
    caixa.querySelector('.def-email').textContent = email;
    form.username.value = email;
  }).catch(() => {});

  function fechar({ focar = false } = {}) {
    form.hidden = true;
    form.reset();
    alerta.textContent = '';
    for (const i of form.querySelectorAll('input[autocomplete="new-password"]')) i.type = 'password';
    form.querySelector('.olho')?.setAttribute('aria-pressed', 'false');
    botao.hidden = false;
    botao.setAttribute('aria-expanded', 'false');
    if (focar) botao.focus();
  }

  // Sem rede não se pode mudar: o botão fica desativado e diz porquê.
  const atualizarRede = () => {
    if (!caixa.isConnected) {
      removeEventListener('online', atualizarRede);
      removeEventListener('offline', atualizarRede);
      return;
    }
    const sem = navigator.onLine === false;
    semRedeTexto.hidden = !sem;
    botao.disabled = sem;
    apagar.disabled = sem;
    if (sem && !form.hidden && guardar.getAttribute('aria-busy') !== 'true') fechar();
  };
  addEventListener('online', atualizarRede);
  addEventListener('offline', atualizarRede);
  atualizarRede();

  botao.addEventListener('click', () => {
    estadoTexto.textContent = '';
    form.hidden = false;
    botao.hidden = true;
    botao.setAttribute('aria-expanded', 'true');
    nova.focus();
  });
  form.querySelector('.cancelar-senha').addEventListener('click', () => fechar({ focar: true }));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (guardar.getAttribute('aria-busy') === 'true') return;
    const v = validarSenhaNova(nova, conf);
    if (v.erro) { alerta.textContent = v.erro; v.campo.focus(); return; }
    alerta.textContent = '';
    const botoes = [...form.querySelectorAll('.def-sim-nao button')];
    ocupar(botoes, true);
    const { error } = await (auth ? auth.updateUser({ password: v.senha }) : Promise.reject(new Error('sem sessão')))
      .catch((erro) => ({ error: erro }));
    ocupar(botoes, false);
    if (error) {
      alerta.textContent = mensagemNovaSenha(error);
      nova.select();
      return;
    }
    fechar({ focar: true });
    estadoTexto.textContent = 'Palavra-passe alterada.';
  });
}

// ---------------------------------------------------------------------------
// Ligação e sessão
// ---------------------------------------------------------------------------

function montarLigacao(caixa) {
  if (estado.demo) {
    caixa.innerHTML = `<div class="def-cabeca"><h2 id="def-lig-titulo">Ligação e sessão</h2></div>
      <p class="def-explica">Dados de exemplo, guardados só neste aparelho. Não há ligação ao Supabase.</p>
      <p class="alerta" role="alert"></p>
      <button type="button" class="botao-sec sair">Sair da demonstração</button>`;
    caixa.querySelector('.sair').addEventListener('click', async (e) => {
      const b = e.currentTarget;
      ocupar([b], true);
      const r = await estado.terminarSessao();
      if (r?.erro) { ocupar([b], false); caixa.querySelector('.alerta').textContent = r.erro; }
    });
    return;
  }
  caixa.innerHTML = `<div class="def-cabeca"><h2 id="def-lig-titulo">Ligação e sessão</h2></div>
    <dl class="def-dados">
      <div><dt>Projeto Supabase</dt><dd class="def-endereco"></dd></div>
    </dl>
    <p class="alerta" role="alert"></p>
    <div class="def-sim-nao def-confirmar-saida" hidden>
      <button type="button" class="botao-sec perigo sim"></button>
      <button type="button" class="botao-sec nao">Cancelar</button>
    </div>
    <div class="def-acoes">
      <button type="button" class="botao-sec terminar">Terminar sessão</button>
      <button type="button" class="botao-sec mudar">Mudar ligação</button>
    </div>`;
  caixa.querySelector('.def-endereco').textContent = estado.endereco() ?? '—';

  const alerta = caixa.querySelector('.alerta');
  const confirmar = caixa.querySelector('.def-confirmar-saida');
  const acoes = [...caixa.querySelectorAll('.def-acoes button')];
  let pedido = null;

  function perguntar(n, ids) {
    pedido.mostradas = ids;
    const acao = pedido.mudarLigacao ? 'mudar a ligação' : 'terminar a sessão';
    alerta.textContent = n === 1
      ? `Há 1 alteração por enviar. Se ${acao} agora, perde-se.`
      : `Há ${n} alterações por enviar. Se ${acao} agora, perdem-se.`;
    confirmar.querySelector('.sim').textContent = pedido.mudarLigacao ? 'Mudar mesmo assim' : 'Terminar mesmo assim';
    confirmar.hidden = false;
    confirmar.querySelector('.nao').focus();
  }

  // aceitar: as alterações por enviar (id_local) que a pessoa aceitou perder. Se entretanto houver
  // outras (outro separador), pergunta outra vez. Sem erro, a página recarrega e nada mais corre aqui.
  async function terminar(aceitar) {
    const r = await estado.terminarSessao({ mudarLigacao: pedido.mudarLigacao, aceitar });
    ocupar([...acoes, ...confirmar.querySelectorAll('button')], false);
    if (r?.pendentes) perguntar(r.pendentes, r.ids);
    else if (r?.erro) { confirmar.hidden = true; alerta.textContent = r.erro; }
  }

  async function sair(mudarLigacao, botao) {
    alerta.textContent = '';
    confirmar.hidden = true;
    ocupar(acoes, true);
    pedido = { mudarLigacao, botao, mostradas: [] };
    // Primeiro tenta enviar o que falta (sem esperar mais de 8 s por uma rede lenta).
    await Promise.race([estado.sincronizar().catch(() => {}), new Promise((r) => { setTimeout(r, 8000); })]);
    await terminar([]);
  }

  caixa.querySelector('.terminar').addEventListener('click', (e) => sair(false, e.currentTarget));
  caixa.querySelector('.mudar').addEventListener('click', (e) => sair(true, e.currentTarget));
  confirmar.querySelector('.nao').addEventListener('click', () => {
    confirmar.hidden = true;
    alerta.textContent = '';
    pedido?.botao.focus();
    pedido = null;
  });
  confirmar.querySelector('.sim').addEventListener('click', () => {
    if (!pedido) return;
    ocupar([...acoes, ...confirmar.querySelectorAll('button')], true);
    terminar(pedido.mostradas); // aceita perder as que foram mostradas na pergunta
  });
}

// ---------------------------------------------------------------------------
// Sobre: atribuição, versão e (só se houver e-mail em config.js) comentários e sugestões
// ---------------------------------------------------------------------------

function montarSobre(caixa) {
  const contacto = String(CONFIG_PADRAO?.contacto ?? '').trim();
  caixa.innerHTML = `<div class="def-cabeca"><h2 id="def-sobre-titulo">Sobre</h2></div>
    ${atribuicaoMealheiro('mealheiro-sobre')}
    <dl class="def-dados"><div><dt>Versão</dt><dd class="def-versao"></dd></div></dl>
    <a class="ligacao def-privacidade" href="privacidade.html">Privacidade</a>
    ${contacto ? '<a class="ligacao def-comentarios" href="">Comentários e sugestões</a>' : ''}`;
  caixa.querySelector('.def-versao').textContent = VERSAO_APP;
  const a = caixa.querySelector('.def-comentarios');
  if (a) a.href = `mailto:${contacto}?subject=${encodeURIComponent('Calendário: comentários e sugestões')}`;
}
