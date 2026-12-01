// Ficheiro de calendário (.ics, RFC 5545) com as férias e as licenças de um ano, para o Calendário
// do iPhone, o Google Calendar ou o Outlook. Eventos de dia inteiro (DTEND é o dia a seguir ao último).
// - Férias: dias seguidos num só evento; fins de semana e feriados pelo meio não cortam o evento.
// - Meio dia de férias: um evento próprio.
// - Licenças: um evento por licença, do início ao fim (a que tocar o ano).
// UID estável (tipo + datas): importar outra vez atualiza em vez de duplicar, onde a app o permite.
import { tipoEfetivo } from './dias.js';
import { intervalo, somarDias, diaDaSemana } from './datas.js';

const DOMINIO = 'calendario.mealheiroapp.pt';
const compacta = (data) => data.replaceAll('-', '');
const dias = (n) => (n === 1 ? '1 dia' : `${String(n).replace('.', ',')} dias`);

// Texto seguro dentro de um valor (RFC 5545, 3.3.11).
const texto = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// Linhas com mais de 75 octetos continuam na seguinte, começada por um espaço (3.1).
function dobrar(linha) {
  const bytes = new TextEncoder().encode(linha);
  if (bytes.length <= 75) return linha;
  const partes = [];
  let atual = '';
  let tam = 0;
  for (const c of linha) {
    const n = new TextEncoder().encode(c).length;
    if (tam + n > (partes.length ? 74 : 75)) { partes.push(atual); atual = ''; tam = 0; }
    atual += c;
    tam += n;
  }
  partes.push(atual);
  return partes.join('\r\n ');
}

function evento({ uid, inicio, fim, resumo, descricao }, carimbo) {
  return [
    'BEGIN:VEVENT',
    `UID:${uid}@${DOMINIO}`,
    `DTSTAMP:${carimbo}`,
    `DTSTART;VALUE=DATE:${compacta(inicio)}`,
    `DTEND;VALUE=DATE:${compacta(somarDias(fim, 1))}`,
    `SUMMARY:${texto(resumo)}`,
    descricao && `DESCRIPTION:${texto(descricao)}`,
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
  ].filter(Boolean);
}

// Eventos do ano (sem o cabeçalho), para os testes e para o ficheiro.
export function eventosDoAno(ano, ctx) {
  const eventos = [];
  let bloco = null; // { inicio, fim, n } das férias em curso
  const fechar = () => {
    if (!bloco) return;
    eventos.push({ uid: `ferias-${bloco.inicio}`, inicio: bloco.inicio, fim: bloco.fim, resumo: 'Férias', descricao: `${dias(bloco.n)} de férias` });
    bloco = null;
  };
  for (const data of intervalo(`${ano}-01-01`, `${ano}-12-31`)) {
    const e = tipoEfetivo(data, ctx);
    if (e.tipo === 'ferias' && e.meio) {
      fechar();
      eventos.push({ uid: `meio-dia-${data}`, inicio: data, fim: data, resumo: 'Meio dia de férias' });
    } else if (e.tipo === 'ferias') {
      if (bloco) { bloco.fim = data; bloco.n++; } else bloco = { inicio: data, fim: data, n: 1 };
    } else if (bloco && (diaDaSemana(data) >= 5 || e.tipo === 'feriado' || e.tipo === 'fim_de_semana')) {
      // Fim de semana ou feriado a meio: as férias continuam se recomeçarem logo a seguir.
    } else {
      fechar();
    }
  }
  fechar();
  for (const l of ctx.licencas || []) {
    if (l.fim < `${ano}-01-01` || l.inicio > `${ano}-12-31`) continue;
    eventos.push({ uid: `licenca-${l.id ?? l.inicio}`, inicio: l.inicio, fim: l.fim, resumo: !l.descricao ? 'Licença' : /^licen[çc]a/i.test(l.descricao) ? l.descricao : `Licença: ${l.descricao}` });
  }
  return eventos.sort((a, b) => a.inicio.localeCompare(b.inicio));
}

// agora: Date (para o DTSTAMP). Devolve o texto do ficheiro, com CRLF.
export function icsDoAno(ano, ctx, agora = new Date()) {
  const carimbo = agora.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const linhas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//Mealheiro//Calendário//PT`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${texto(`Férias e licenças ${ano}`)}`,
    ...eventosDoAno(ano, ctx).flatMap((ev) => evento(ev, carimbo)),
    'END:VCALENDAR',
  ];
  return `${linhas.map(dobrar).join('\r\n')}\r\n`;
}
