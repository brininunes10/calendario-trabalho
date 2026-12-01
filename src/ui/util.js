// Peças partilhadas pelos ecrãs do mês, do dia e do recibo.

import { estado } from '../app.js';
import { notasAtuais, TIPOS_NOTA } from '../logica/notas.js';
import { formatoHoras } from '../logica/horas.js';
import { nomeMes, diaEMes, euros } from '../logica/formato.js';
import { abrirNota } from './nota.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Aparência e nome de cada tipo efetivo. O feriado diz o nome do feriado.
// letra: marca curta da DESIGN.md, por baixo do número na grelha do telemóvel (o tipo nunca vai só pela cor).
export function aparencia(e) {
  // Meio dia de férias ou de falta: meia célula na cor do tipo; a letra leva «½».
  if (e.meio && e.tipo === 'ferias') return { classe: 'fer meio', nome: 'Meio dia de férias', rotulo: '½ Férias', letra: '½F' };
  if (e.meio && e.tipo === 'falta') return { classe: 'fa meio', nome: 'Meio dia de falta', rotulo: '½ Falta', letra: '½Fa' };
  if (e.tipo === 'trabalho' && e.naLicenca) return { classe: 'tl', nome: 'Trabalho na licença', rotulo: 'Trabalho na licença', letra: 'TL' };
  switch (e.tipo) {
    case 'trabalho': return { classe: 'trabalho', nome: 'Trabalho', rotulo: '', letra: '' };
    case 'ferias': return { classe: 'fer', nome: 'Férias', rotulo: 'Férias', letra: 'F' };
    case 'licenca': return { classe: 'lic', nome: 'Licença', rotulo: 'Licença', letra: 'L' };
    case 'feriado': return { classe: 'hol', nome: e.feriado ? `Feriado, ${e.feriado}` : 'Feriado', rotulo: e.feriado ?? 'Feriado', letra: 'Fer' };
    case 'falta': return { classe: 'fa', nome: 'Falta', rotulo: 'Falta', letra: 'Fa' };
    case 'fim_de_semana': return { classe: 'we', nome: 'Fim de semana', rotulo: '', letra: '' };
    default: return { classe: 'fora', nome: 'Antes do início', rotulo: '', letra: '' };
  }
}

// Linha do resumo do mês/ano (spec 9): "2 dias trabalhados durante a licença · pagos à parte: 2 dias (12,00 €)".
// Vazia quando não há nem dias trabalhados na licença nem pagamentos à parte.
export function linhaLicenca(trabalhados, pagos) {
  if (!trabalhados && !pagos.dias && !pagos.cent) return '';
  const t = `${trabalhados} ${trabalhados === 1 ? 'dia trabalhado' : 'dias trabalhados'} durante a licença`;
  const p = `pagos à parte: ${pagos.dias === 1 ? '1 dia' : `${pagos.dias} dias`} (${euros(pagos.cent)})`;
  return `<p class="na-licenca">${t} · ${p}</p>`;
}

// Data e hora no fuso do aparelho: '27/11/2026, 14:05'.
const dataHoraFmt = new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const dataHora = (iso) => (iso && !Number.isNaN(Date.parse(iso)) ? dataHoraFmt.format(new Date(iso)) : '');

// Junta a cada nota o número de anexos à vista e se tem versões por enviar (sem número do servidor).
export function completarNotas(lista, versoes, anexos) {
  const porEnviar = new Set(versoes.filter((v) => v.versao == null).map((v) => v.nota_id));
  for (const n of lista) {
    const ocultos = new Set(n.anexos_ocultos);
    n.anexos = anexos.filter((a) => a.nota_id === n.id && !ocultos.has(a.id)).length;
    n.porEnviar = porEnviar.has(n.id);
  }
  return lista;
}

// Notas atuais (não arquivadas) de um mês 'AAAA-MM' ou de um dia, com o número de anexos.
export async function lerNotas({ mes, data, ano }) {
  const [notas, versoes, anexos] = await Promise.all(['notas', 'nota_versoes', 'anexos'].map((t) => estado.local.ler(t)));
  const lista = notasAtuais(notas, versoes, { mes: ano ? `${ano}-` : mes ?? data.slice(0, 7) }).filter((n) => !data || n.data === data);
  return completarNotas(lista, versoes, anexos);
}

// Cartão de nota (lista do mês, folha do dia, ecrã Notas). Tocar abre a nota.
// detalhe: mostra também quando foi criada, quantas versões tem e se está arquivada.
export function cartaoNota(n, { detalhe = false } = {}) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'nota';
  const [, m, d] = n.data.split('-').map(Number);
  const horas = [n.hora_entrada && `Entrada ${n.hora_entrada.slice(0, 5)}`, n.hora_saida && `Saída ${n.hora_saida.slice(0, 5)}`].filter(Boolean);
  // O nome vai isolado (<bdi>): um nome em árabe ou hebraico não troca a ordem do resto da linha.
  const meta = [n.pessoa && `<bdi>${esc(n.pessoa)}</bdi>`, n.anexos && (n.anexos === 1 ? '1 anexo' : `${n.anexos} anexos`), n.porEnviar && 'por enviar'].filter(Boolean);
  const registo = detalhe
    ? [n.arquivada && 'arquivada', `criada a ${dataHora(n.criada_em)}`, n.versoes > 1 && `${n.versoes} versões`].filter(Boolean)
    : [];
  b.innerHTML = `<span class="nota-quando"><b>${d}</b>${nomeMes(m).slice(0, 3)}</span>
    <span class="nota-corpo">
      <span class="nota-tipo">${esc([TIPOS_NOTA[n.tipo] ?? n.tipo, ...horas].join(' · '))}</span>
      ${n.texto ? `<span class="nota-texto" dir="auto">${esc(n.texto)}</span>` : ''}
      ${meta.length ? `<span class="nota-meta">${meta.join(' · ')}</span>` : ''}
      ${registo.length ? `<span class="nota-meta nota-registo">${esc(registo.join(' · '))}</span>` : ''}
    </span>`;
  if (n.arquivada) b.classList.add('arquivada');
  b.setAttribute('aria-label', [`${diaEMes(n.data)}, ${TIPOS_NOTA[n.tipo] ?? n.tipo}`, n.texto].filter(Boolean).join(': '));
  b.addEventListener('click', () => abrirNota(n.id, { data: n.data }));
  return b;
}

// Linha do banco de horas para os resumos (Mês e Ano). b: bancoDeHoras(...). Sem nada para contar, ''.
// Notas com horas num ano sem horário: um convite a escrever o horário nas Definições (.ir-horario).
export function linhaBanco(b, rotulo) {
  if (!b.contadas && !b.consultas) {
    return b.semHorario ? '<p class="sem-concelho">Há notas com horas. Escreva o horário normal nas <a href="#definicoes" class="ir-horario">Definições</a> para contar o banco de horas.</p>' : '';
  }
  const partes = [
    b.mais && `${formatoHoras(b.mais)} a mais`,
    b.menos && `${formatoHoras(b.menos)} em saídas e entradas fora de horas`,
    b.consultas && `consultas: ${formatoHoras(b.consultas)}, à parte`,
  ].filter(Boolean);
  return `<div class="banco"><span>${esc(rotulo)}</span><b>${formatoHoras(b.saldo, { sinal: true })}</b></div>
    <p class="banco-detalhe">${esc(partes.join(' · '))}</p>`;
}

// Descarrega um Blob com um nome de ficheiro (CSV, .ics…).
export function descarregar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
