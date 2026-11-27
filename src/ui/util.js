// Peças partilhadas pelos ecrãs do mês, do dia e do recibo.

import { estado } from '../app.js';
import { notasAtuais, TIPOS_NOTA } from '../logica/notas.js';
import { nomeMes, diaEMes } from '../logica/formato.js';
import { abrirNota } from './nota.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Aparência e nome de cada tipo efetivo. O feriado diz o nome do feriado.
export function aparencia(e) {
  if (e.tipo === 'trabalho' && e.naLicenca) return { classe: 'tl', nome: 'Trabalho na licença', rotulo: 'Trabalho na licença' };
  switch (e.tipo) {
    case 'trabalho': return { classe: 'trabalho', nome: 'Trabalho', rotulo: '' };
    case 'ferias': return { classe: 'fer', nome: 'Férias', rotulo: 'Férias' };
    case 'licenca': return { classe: 'lic', nome: 'Licença', rotulo: 'Licença' };
    case 'feriado': return { classe: 'hol', nome: e.feriado ? `Feriado, ${e.feriado}` : 'Feriado', rotulo: e.feriado ?? 'Feriado' };
    case 'falta': return { classe: 'fa', nome: 'Falta', rotulo: 'Falta' };
    case 'fim_de_semana': return { classe: 'we', nome: 'Fim de semana', rotulo: '' };
    default: return { classe: 'fora', nome: 'Antes do início', rotulo: '' };
  }
}

// Notas atuais (não arquivadas) de um mês 'AAAA-MM' ou de um dia, com o número de anexos.
export async function lerNotas({ mes, data }) {
  const [notas, versoes, anexos] = await Promise.all(['notas', 'nota_versoes', 'anexos'].map((t) => estado.local.ler(t)));
  const lista = notasAtuais(notas, versoes, { mes: mes ?? data.slice(0, 7) }).filter((n) => !data || n.data === data);
  for (const n of lista) {
    const ocultos = new Set(n.anexos_ocultos);
    n.anexos = anexos.filter((a) => a.nota_id === n.id && !ocultos.has(a.id)).length;
  }
  return lista;
}

// Cartão de nota (lista do mês e folha do dia). Tocar abre a nota (Tarefa 8).
export function cartaoNota(n) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'nota';
  const [, m, d] = n.data.split('-').map(Number);
  const horas = [n.hora_entrada && `Entrada ${n.hora_entrada.slice(0, 5)}`, n.hora_saida && `Saída ${n.hora_saida.slice(0, 5)}`].filter(Boolean);
  const meta = [n.pessoa, n.anexos && (n.anexos === 1 ? '1 anexo' : `${n.anexos} anexos`)].filter(Boolean);
  b.innerHTML = `<span class="nota-quando"><b>${d}</b>${nomeMes(m).slice(0, 3)}</span>
    <span class="nota-corpo">
      <span class="nota-tipo">${esc([TIPOS_NOTA[n.tipo] ?? n.tipo, ...horas].join(' · '))}</span>
      <span class="nota-texto">${esc(n.texto)}</span>
      ${meta.length ? `<span class="nota-meta">${esc(meta.join(' · '))}</span>` : ''}
    </span>`;
  b.setAttribute('aria-label', `${diaEMes(n.data)}, ${TIPOS_NOTA[n.tipo] ?? n.tipo}: ${n.texto}`);
  b.addEventListener('click', () => abrirNota({ id: n.id, data: n.data }));
  return b;
}
