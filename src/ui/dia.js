// Detalhe do dia: folha que sobe de baixo (telemóvel) ou painel à direita (computador).
// Um toque num tipo grava logo; "Aplicar até…" estende o tipo aos dias úteis seguintes; "Repor" apaga a marcação.

import { estado } from '../app.js';
import { tipoEfetivo } from '../logica/dias.js';
import { diaDaSemana, intervalo, somarDias } from '../logica/datas.js';
import { nomeDiaLongo, diaEMes } from '../logica/formato.js';
import { abrirFolha } from './folha.js';
import { aparencia, cartaoNota, lerNotas } from './mes.js';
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
const dataValida = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`))
  && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

export function abrirDia(data) {
  const corpo = document.createElement('div');
  corpo.className = 'dia-detalhe';
  corpo.innerHTML = `<p class="dia-estado"></p>
    <div class="tipos" role="group" aria-label="Tipo do dia">
      ${TIPOS.map(([t, nome, classe]) => `<button type="button" class="tipo ${classe}" data-tipo="${t}" aria-pressed="false">${nome}</button>`).join('')}
    </div>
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
      <button type="button" class="botao-sec nova-nota">Nova nota</button>
    </section>`;

  const estadoTxt = corpo.querySelector('.dia-estado');
  const repor = corpo.querySelector('.repor');
  const reporLinha = corpo.querySelector('.repor-linha');
  const ajuda = corpo.querySelector('.aplicar .ajuda');
  const aplicarEstado = corpo.querySelector('.aplicar-estado');
  const ate = corpo.querySelector('input[name="ate"]');
  let atual = null; // tipo efetivo do dia, do último desenho

  async function desenhar() {
    const [ctx, notas] = await Promise.all([estado.ctx(), lerNotas({ data })]);
    const e = tipoEfetivo(data, ctx);
    atual = e;
    const semMarca = tipoEfetivo(data, { ...ctx, marcacoes: new Map([...ctx.marcacoes].filter(([d]) => d !== data)) });
    const a = aparencia(e);
    estadoTxt.textContent = e.marcado ? `${a.nome}, marcado à mão.` : `${a.nome}.`;
    if (e.feriado && e.tipo !== 'feriado') estadoTxt.textContent += ` Feriado: ${e.feriado}.`;
    for (const b of corpo.querySelectorAll('.tipo')) b.setAttribute('aria-pressed', String(b.dataset.tipo === e.tipo));
    reporLinha.hidden = !e.marcado;
    corpo.querySelector('.repor-ajuda').textContent = `Volta a ${aparencia(semMarca).nome}.`;
    ajuda.textContent = NOME[e.tipo]
      ? `Marca ${NOME[e.tipo]} nos dias úteis desde este dia até à data escolhida, sem fins de semana nem feriados.`
      : 'Escolha primeiro um tipo para este dia.';
    const lista = corpo.querySelector('.dia-notas .lista');
    lista.replaceChildren(...notas.map(cartaoNota));
    if (!notas.length) lista.innerHTML = '<p class="vazio-texto">Sem notas neste dia.</p>';
  }

  async function gravar(ops) {
    for (const op of ops) await estado.sync.aplicar(op);
    estado.sincronizar();
  }

  corpo.querySelector('.tipos').addEventListener('click', async (ev) => {
    const b = ev.target.closest('.tipo');
    if (!b) return;
    for (const x of corpo.querySelectorAll('.tipo')) x.setAttribute('aria-pressed', String(x === b));
    await gravar([{ tabela: 'dias', tipo: 'upsert', linha: { data, tipo: b.dataset.tipo } }]);
  });

  repor.addEventListener('click', async () => {
    if (!atual?.marcado) return;
    await gravar([{ tabela: 'dias', tipo: 'delete', linha: { data } }]);
    // O foco estava no botão que desaparece: passa para o tipo que ficou.
    await desenhar();
    corpo.querySelector('.tipo[aria-pressed="true"]')?.focus();
  });

  corpo.querySelector('.aplicar-linha').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fim = ate.value;
    const tipo = atual?.tipo;
    aplicarEstado.classList.remove('erro');
    const erro = (t) => { aplicarEstado.textContent = t; aplicarEstado.classList.add('erro'); };
    if (!NOME[tipo]) return erro('Escolha primeiro um tipo para este dia.');
    if (!dataValida(fim)) return erro('Escolha a data final.');
    if (fim <= data) return erro(`Escolha uma data depois de ${diaEMes(data)}.`);
    if (fim > somarDias(data, MAX_DIAS)) return erro('Escolha uma data até um ano depois deste dia.');
    const ctx = await estado.ctx();
    const uteis = intervalo(data, fim).filter((d) => diaDaSemana(d) < 5 && !tipoEfetivo(d, ctx).feriado);
    await gravar(uteis.map((d) => ({ tabela: 'dias', tipo: 'upsert', linha: { data: d, tipo } })));
    aplicarEstado.textContent = `${uteis.length === 1 ? '1 dia marcado' : `${uteis.length} dias marcados`} como ${NOME[tipo]}.`;
  });

  corpo.querySelector('.nova-nota').addEventListener('click', () => abrirNota({ data }));

  const parar = estado.sync.aoMudar(() => desenhar());
  const titulo = `${nomeDiaLongo(diaDaSemana(data))}, ${diaEMes(data)}`;
  const folha = abrirFolha(corpo, {
    titulo,
    aoFechar: () => {
      parar();
      // A grelha pode ter sido redesenhada: o foco volta ao dia.
      if (!document.activeElement || document.activeElement === document.body) {
        document.querySelector(`.grelha [data-data="${data}"]`)?.focus({ preventScroll: true });
      }
    },
  });
  desenhar();
  return folha;
}
