// Detalhe do dia: folha que sobe de baixo (telemóvel) ou painel à direita (computador).
// Um toque num tipo grava logo; "Aplicar até…" estende o tipo aos dias úteis seguintes; "Repor" apaga a marcação.

import { estado } from '../app.js';
import { tipoEfetivo, configAno } from '../logica/dias.js';
import { comProposta } from '../logica/anos.js';
import { diaDaSemana, intervalo, somarDias, dataValida } from '../logica/datas.js';
import { nomeDiaLongo, diaEMes } from '../logica/formato.js';
import { abrirFolha } from './folha.js';
import { aparencia, cartaoNota, lerNotas } from './util.js';
import { abrirNota } from './nota.js';

const TIPOS = [
  ['trabalho', 'Trabalho', 'trabalho'],
  ['ferias', 'Férias', 'fer'],
  ['licenca', 'Licença', 'lic'],
  ['feriado', 'Feriado', 'hol'],
  ['falta', 'Falta', 'fa'],
];
const NOME = Object.fromEntries(TIPOS.map(([t, n]) => [t, n]));
const MAX_DIAS = 366;

// Contexto como o do Mês e do Ano: um ano ainda sem definições usa a proposta (Carnaval e
// transitadas a partir do ano anterior), sem a gravar. anos: os anos que o contexto tem de cobrir.
async function ctxComProposta(...anos) {
  let ctx = await estado.ctx();
  for (const ano of new Set(anos)) ctx = comProposta(ano, ctx, estado.hoje());
  return ctx;
}
const ERRO_GRAVAR = 'Não foi possível guardar neste aparelho. Tente outra vez.';

// Dias úteis (seg–sex, sem feriado calculado, desde a data de início do ano) entre inicio e fim.
// Devolve os que ficam com o tipo e, desses, os que é preciso gravar (os outros já o têm).
export function diasParaAplicar(inicio, fim, tipo, ctx) {
  const uteis = intervalo(inicio, fim).filter((d) => {
    if (diaDaSemana(d) >= 5) return false;
    if (d < configAno(Number(d.slice(0, 4)), ctx).inicio) return false;
    return !tipoEfetivo(d, ctx).feriado;
  });
  // Um meio dia do mesmo tipo passa a dia inteiro.
  const gravar = uteis.filter((d) => { const e = tipoEfetivo(d, ctx); return e.tipo !== tipo || e.meio; });
  return { uteis, gravar };
}

export function abrirDia(data) {
  const corpo = document.createElement('div');
  corpo.className = 'dia-detalhe';
  corpo.innerHTML = `<p class="dia-estado"></p>
    <p class="dia-aviso" role="alert"></p>
    <div class="tipos" role="group" aria-label="Tipo do dia">
      ${TIPOS.map(([t, nome, classe]) => `<button type="button" class="tipo ${classe}" data-tipo="${t}" aria-pressed="false">${nome}</button>`).join('')}
    </div>
    <label class="caixa meio-dia" hidden><input type="checkbox" name="meio"> Só meio dia <span class="ajuda">(o resto do dia é trabalho e conta para o subsídio)</span></label>
    <div class="repor-linha"><button type="button" class="ligacao repor">Repor</button><span class="repor-ajuda"></span></div>
    <section class="aplicar" aria-labelledby="aplicar-titulo">
      <h3 id="aplicar-titulo">Aplicar até…</h3>
      <p class="ajuda"></p>
      <form class="aplicar-linha" novalidate>
        <label class="aplicar-campo"><span>Até</span><input type="date" name="ate" min="${somarDias(data, 1)}"></label>
        <button type="submit" class="botao-sec">Aplicar</button>
      </form>
      <p class="aplicar-estado" role="status"></p>
    </section>
    <section class="dia-notas" aria-labelledby="dia-notas-titulo">
      <h3 id="dia-notas-titulo">Notas do dia</h3>
      <div class="lista"></div>
      <div class="dia-notas-botoes">
        <button type="button" class="botao-sec nova-nota">Nova nota</button>
        <button type="button" class="botao-sec nota-almoco">Trabalhei no almoço</button>
      </div>
    </section>`;

  const estadoTxt = corpo.querySelector('.dia-estado');
  const aviso = corpo.querySelector('.dia-aviso');
  const repor = corpo.querySelector('.repor');
  const reporLinha = corpo.querySelector('.repor-linha');
  const ajuda = corpo.querySelector('.aplicar .ajuda');
  const aplicarEstado = corpo.querySelector('.aplicar-estado');
  const ate = corpo.querySelector('input[name="ate"]');
  const escolhido = () => corpo.querySelector('.tipo[aria-pressed="true"]')?.dataset.tipo ?? null;
  const meioLinha = corpo.querySelector('.meio-dia');
  const meio = meioLinha.querySelector('input');
  const PODE_MEIO = new Set(['ferias', 'falta']);
  let marcado = false;

  // Redesenho agrupado (várias mudanças seguidas = um desenho) e sem desenhos atrasados por cima de novos.
  let vez = 0;
  let agendado = false;
  function agendar() {
    if (agendado) return;
    agendado = true;
    queueMicrotask(() => { agendado = false; desenhar(); });
  }

  async function desenhar() {
    const minha = ++vez;
    const [ctx, notas] = await Promise.all([ctxComProposta(Number(data.slice(0, 4))), lerNotas({ data })]);
    if (minha !== vez) return;
    const e = tipoEfetivo(data, ctx);
    marcado = e.marcado;
    const semMarca = tipoEfetivo(data, { ...ctx, marcacoes: new Map([...ctx.marcacoes].filter(([d]) => d !== data)) });
    const a = aparencia(e);
    estadoTxt.textContent = e.marcado ? `${a.nome}, marcado à mão.` : `${a.nome}.`;
    if (e.feriado && e.tipo !== 'feriado') estadoTxt.textContent += ` Feriado: ${e.feriado}.`;
    for (const b of corpo.querySelectorAll('.tipo')) b.setAttribute('aria-pressed', String(b.dataset.tipo === e.tipo));
    reporLinha.hidden = !e.marcado;
    // Meio dia: só para férias e faltas marcadas neste dia.
    meioLinha.hidden = !(e.marcado && PODE_MEIO.has(e.tipo));
    meio.checked = e.meio;
    corpo.querySelector('.repor-ajuda').textContent = `Fica outra vez como ${aparencia(semMarca).nome}.`;
    ajuda.textContent = NOME[e.tipo]
      ? `Marca ${NOME[e.tipo]} em todos os dias úteis, deste dia até à data escolhida. Fins de semana e feriados ficam como estão.`
      : 'Escolha primeiro um tipo para este dia.';
    const lista = corpo.querySelector('.dia-notas .lista');
    lista.replaceChildren(...notas.map(cartaoNota));
    if (!notas.length) lista.innerHTML = '<p class="vazio-texto">Sem notas neste dia.</p>';
  }

  // Grava; se falhar, volta a mostrar o que está guardado e avisa. Devolve true se gravou.
  async function gravar(ops) {
    aviso.textContent = '';
    try {
      if (ops.length === 1) await estado.sync.aplicar(ops[0]);
      else if (ops.length) await estado.sync.aplicarVarias(ops);
    } catch (erro) {
      console.error(erro);
      aviso.textContent = ERRO_GRAVAR;
      agendar();
      return false;
    }
    estado.sincronizar();
    return true;
  }

  corpo.querySelector('.tipos').addEventListener('click', async (ev) => {
    const b = ev.target.closest('.tipo');
    if (!b) return;
    for (const x of corpo.querySelectorAll('.tipo')) x.setAttribute('aria-pressed', String(x === b));
    await gravar([{ tabela: 'dias', tipo: 'upsert', linha: { data, tipo: b.dataset.tipo, meio: false } }]);
  });

  meio.addEventListener('change', async () => {
    const tipo = escolhido();
    if (!PODE_MEIO.has(tipo)) return;
    await gravar([{ tabela: 'dias', tipo: 'upsert', linha: { data, tipo, meio: meio.checked } }]);
  });

  repor.addEventListener('click', async () => {
    if (!marcado) return;
    if (!(await gravar([{ tabela: 'dias', tipo: 'delete', linha: { data } }]))) return;
    // O foco estava no botão que desaparece: passa para o tipo que ficou.
    await desenhar();
    corpo.querySelector('.tipo[aria-pressed="true"]')?.focus();
  });

  corpo.querySelector('.aplicar-linha').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fim = ate.value;
    const tipo = escolhido();
    aplicarEstado.classList.remove('erro');
    const erro = (t) => { aplicarEstado.textContent = t; aplicarEstado.classList.add('erro'); };
    if (!NOME[tipo]) return erro('Escolha primeiro um tipo para este dia.');
    if (!dataValida(fim)) return erro('Escolha a data final.');
    if (fim <= data) return erro(`Escolha uma data depois de ${diaEMes(data)}.`);
    if (fim > somarDias(data, MAX_DIAS)) return erro('Escolha uma data até um ano depois deste dia.');
    const { gravar: mudar } = diasParaAplicar(data, fim, tipo, await ctxComProposta(Number(data.slice(0, 4)), Number(fim.slice(0, 4))));
    if (!(await gravar(mudar.map((d) => ({ tabela: 'dias', tipo: 'upsert', linha: { data: d, tipo, meio: false } }))))) {
      return erro(ERRO_GRAVAR);
    }
    // Conta só os dias que mudaram (os que já tinham o tipo ficam como estavam).
    const n = mudar.length;
    aplicarEstado.textContent = n ? `${n === 1 ? '1 dia alterado' : `${n} dias alterados`} para ${NOME[tipo]}.` : 'Esses dias já tinham este tipo.';
  });

  corpo.querySelector('.nova-nota').addEventListener('click', () => abrirNota(null, { data }));
  corpo.querySelector('.nota-almoco').addEventListener('click', () => abrirNota(null, { data, tipo: 'almoco' }));

  const parar = estado.sync.aoMudar(agendar);
  const celula = () => document.querySelector(`.grelha [data-data="${data}"]`);
  const folha = abrirFolha(corpo, {
    titulo: `${nomeDiaLongo(diaDaSemana(data))}, ${diaEMes(data)}`,
    aoFechar: parar,
    // A grelha foi redesenhada enquanto a folha estava aberta: o foco volta ao mesmo dia.
    devolverFoco: () => celula()?.focus({ preventScroll: true }),
  });
  desenhar();
  return folha;
}
