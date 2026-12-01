// Criar e editar notas. Uma nota é um registo: nada se altera nem se apaga.
// Guardar uma edição, mudar o dia, esconder um anexo ou arquivar = uma versão nova (cópia completa dos campos).
// Os anexos novos ficam ligados ao id da versão em que foram juntos.

import { estado } from '../app.js';
import { TIPOS_NOTA, historico, pessoasUsadas, horasDaNota } from '../logica/notas.js';
import { formatoHoras } from '../logica/horas.js';
import { configAno } from '../logica/dias.js';
import { dataLonga, diaEMes } from '../logica/formato.js';
import { dataValida } from '../logica/datas.js';
import { abrirFolha } from './folha.js';
import { esc, dataHora } from './util.js';
import { reduzirImagem, nomeReduzido, opAnexo, ACCEPT, TIPOS_ACEITES, TIPOS_IMAGEM } from './imagem.js';

const ERRO_GRAVAR = 'Não foi possível guardar neste aparelho. Tente outra vez.';
const CINCO_MIN = 5 * 60 * 1000;
const hora = (h) => (h ? String(h).slice(0, 5) : null);
const limpo = (s) => (s ?? '').trim() || null;
let n = 0;

const kb = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 1 });
export function tamanho(bytes) {
  if (bytes == null) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${kb.format(bytes / 1024 / 1024)} MB`;
}

// Campos de uma versão, como se comparam e se gravam.
function campos(v) {
  return {
    data: v.data,
    tipo: v.tipo,
    hora_entrada: hora(v.hora_entrada),
    hora_saida: hora(v.hora_saida),
    minutos: v.tipo === 'almoco' && v.minutos > 0 ? v.minutos : null,
    pessoa: limpo(v.pessoa),
    texto: v.texto ?? '',
    arquivada: Boolean(v.arquivada),
    anexos_ocultos: [...(v.anexos_ocultos ?? [])].sort(),
  };
}
const iguais = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const quandoAnexo = (a) => a.criado_em ?? a.criado_no_aparelho;

// ---------------------------------------------------------------------------
// Histórico (folha e vista de impressão)
// ---------------------------------------------------------------------------

// "escrita a … · registada a …" quando a hora do aparelho e a do servidor diferem mais de 5 minutos.
export function quandoVersao(v) {
  const escrita = v.criada_no_aparelho;
  const registada = v.criada_em;
  if (!registada) return `escrita a ${dataHora(escrita)} · por enviar`;
  if (escrita && Math.abs(Date.parse(registada) - Date.parse(escrita)) > CINCO_MIN) {
    return `escrita a ${dataHora(escrita)} · registada a ${dataHora(registada)}`;
  }
  return `registada a ${dataHora(registada)}`;
}

function mudancas(antes, depois, anexos) {
  if (!antes) return ['Primeira versão'];
  const nome = (id) => anexos.find((a) => a.id === id)?.nome ?? 'anexo';
  const linha = (rotulo, a, b) => `${rotulo}: ${a ?? '—'} → ${b ?? '—'}`;
  const m = [];
  if (antes.data !== depois.data) m.push(linha('Dia', dataLonga(antes.data), dataLonga(depois.data)));
  if (antes.tipo !== depois.tipo) m.push(linha('Tipo', TIPOS_NOTA[antes.tipo], TIPOS_NOTA[depois.tipo]));
  if (hora(antes.hora_entrada) !== hora(depois.hora_entrada)) m.push(linha('Entrada', hora(antes.hora_entrada), hora(depois.hora_entrada)));
  if (hora(antes.hora_saida) !== hora(depois.hora_saida)) m.push(linha('Saída', hora(antes.hora_saida), hora(depois.hora_saida)));
  const noAlmoco = (v) => (v.tipo === 'almoco' && v.minutos > 0 ? formatoHoras(v.minutos) : null);
  if (noAlmoco(antes) !== noAlmoco(depois)) m.push(linha('Tempo no almoço', noAlmoco(antes), noAlmoco(depois)));
  if (limpo(antes.pessoa) !== limpo(depois.pessoa)) m.push(linha('Quem', limpo(antes.pessoa), limpo(depois.pessoa)));
  if ((antes.texto ?? '') !== (depois.texto ?? '')) m.push('Texto alterado');
  const oa = new Set(antes.anexos_ocultos ?? []);
  const od = new Set(depois.anexos_ocultos ?? []);
  for (const id of od) if (!oa.has(id)) m.push(`Anexo escondido: ${nome(id)}`);
  for (const id of oa) if (!od.has(id)) m.push(`Anexo de novo à vista: ${nome(id)}`);
  if (!antes.arquivada && depois.arquivada) m.push('Arquivada');
  if (antes.arquivada && !depois.arquivada) m.push('Saiu do arquivo');
  return m;
}

// HTML do histórico completo de uma nota (versões da mais antiga para a mais recente).
export function htmlHistorico(versoes, anexos) {
  const vs = historico(versoes);
  return `<ol class="historico">${vs.map((v, i) => {
    const juntos = anexos.filter((a) => a.versao_id === v.id).map((a) => `Anexo junto: ${a.nome}`);
    const lista = [...mudancas(vs[i - 1], v, anexos), ...juntos];
    if (i > 0 && lista.length === 0) lista.push('Sem alterações nos campos');
    const horas = horasDaNota(v);
    return `<li class="versao">
      <h3>${v.versao != null ? `Versão ${v.versao}` : 'Versão por enviar'}</h3>
      <p class="versao-quando">${esc(quandoVersao(v))}</p>
      <ul class="mudancas">${lista.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      <dl class="versao-campos">
        <dt>Dia</dt><dd>${esc(dataLonga(v.data))}</dd>
        <dt>Tipo</dt><dd>${esc([TIPOS_NOTA[v.tipo] ?? v.tipo, ...horas].join(' · '))}</dd>
        ${limpo(v.pessoa) ? `<dt>Quem</dt><dd>${esc(v.pessoa)}</dd>` : ''}
        ${v.arquivada ? '<dt>Estado</dt><dd>Arquivada</dd>' : ''}
      </dl>
      ${v.texto ? `<p class="versao-texto">${esc(v.texto)}</p>` : ''}
    </li>`;
  }).join('')}</ol>`;
}

function abrirHistorico(versoes, anexos) {
  const corpo = document.createElement('div');
  corpo.className = 'historico-corpo';
  corpo.innerHTML = `<p class="ajuda-historico">Cada alteração fica guardada como uma versão. As versões anteriores não mudam.</p>${htmlHistorico(versoes, anexos)}`;
  return abrirFolha(corpo, { titulo: 'Histórico' });
}

// ---------------------------------------------------------------------------
// Ver um anexo: do aparelho (se foi junto aqui ou ainda não foi enviado) ou por ligação temporária.
// ---------------------------------------------------------------------------

export async function abrirAnexo(a) {
  const corpo = document.createElement('div');
  corpo.className = 'anexo-ver';
  corpo.innerHTML = '<p class="aviso-anexo" role="status">A abrir…</p>';
  let url = null;
  let fechada = false;
  // Ligações de objeto (do aparelho ou do servidor de exemplo) libertam-se ao fechar,
  // também se a folha fechou antes de o ficheiro chegar.
  const libertar = () => { if (url?.startsWith('blob:')) URL.revokeObjectURL(url); };
  const folha = abrirFolha(corpo, { titulo: a.nome, aoFechar: () => { fechada = true; libertar(); } });
  const tipo = (a.tipo_mime ?? '').toLowerCase();
  try {
    const blob = await estado.local.lerFicheiro(a.id).catch(() => null);
    // O tipo do registo manda (não o do ficheiro guardado).
    if (blob) url = URL.createObjectURL(new Blob([blob], { type: tipo || 'application/octet-stream' }));
    else url = await estado.remoto.urlTemporario(a.caminho);
  } catch (erro) {
    console.error(erro);
    if (!fechada) corpo.querySelector('.aviso-anexo').textContent = 'Não foi possível abrir o anexo. Confirme a ligação à internet e tente outra vez.';
    return folha;
  }
  if (fechada) { libertar(); return folha; }
  // Mostra-se como <img> (um SVG numa <img> não corre código). Noutra janela só PDF e fotografias.
  const imagem = tipo.startsWith('image/');
  const abrirFora = TIPOS_ACEITES.includes(tipo);
  corpo.innerHTML = `${imagem ? '<img alt="">' : ''}
    <p class="anexo-info">${esc([tamanho(a.tamanho), quandoAnexo(a) && `junto a ${dataHora(quandoAnexo(a))}`].filter(Boolean).join(' · '))}</p>
    ${abrirFora ? `<a class="botao" target="_blank" rel="noopener">${TIPOS_IMAGEM.includes(tipo) ? 'Abrir noutra janela' : 'Abrir o PDF'}</a>` : ''}
    ${!imagem && !abrirFora ? '<p class="aviso-anexo">Este tipo de ficheiro não se pode abrir aqui.</p>' : ''}`;
  if (imagem) {
    const img = corpo.querySelector('img');
    img.alt = a.nome;
    img.src = url;
  }
  const ligacao = corpo.querySelector('a');
  if (ligacao) ligacao.href = url;
  return folha;
}

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------

// tipo: o tipo já escolhido numa nota nova (ex.: 'almoco', do atalho "Trabalhei no almoço" do dia).
export async function abrirNota(id = null, { data = null, aviso = '', tipo = null } = {}) {
  const [notas, versoes, anexos] = await Promise.all(['notas', 'nota_versoes', 'anexos'].map((t) => estado.local.ler(t)));
  const nota = id ? notas.find((x) => x.id === id) ?? null : null;
  const vs = nota ? historico(versoes.filter((v) => v.nota_id === id)) : [];
  const atual = vs.at(-1) ?? null;
  const existe = Boolean(atual);
  const notaId = existe ? id : crypto.randomUUID();
  const base = campos(atual ?? { data: data ?? estado.hoje(), tipo, texto: '' });
  // Tempo de almoço do ano (Definições → Ano → Horário normal), para começar o campo "Quanto tempo".
  const ctxAno = await estado.ctx();
  const almocoDoAno = (d) => configAno(Number(String(d).slice(0, 4)), ctxAno).almoco_min || 60;
  const MINUTOS = Array.from({ length: 16 }, (_, i) => (i + 1) * 15); // 15 min a 4 h
  const doNota = anexos.filter((a) => a.nota_id === notaId).sort((x, y) => (Date.parse(quandoAnexo(x)) || 0) - (Date.parse(quandoAnexo(y)) || 0));
  const ocultosAntes = new Set(base.anexos_ocultos);
  const ocultos = new Set(ocultosAntes);
  const novos = []; // { chave, nome, original, blob, pronto }
  let preparos = [];
  let notaGravada = existe;
  const k = ++n;

  const form = document.createElement('form');
  form.className = 'nota-form';
  form.noValidate = true;
  const pessoas = pessoasUsadas(versoes);
  const registo = existe ? [
    `criada a ${dataHora(nota.criada_em ?? nota.criada_no_aparelho)}${nota.criada_em ? '' : ' · por enviar'}`,
  ] : [];
  form.innerHTML = `
    ${existe ? `<p class="nota-info">${esc(registo.join(' · '))}${vs.length > 1 ? ` · <button type="button" class="ligacao ver-historico">${vs.length} versões</button>` : ''}</p>` : ''}
    ${base.arquivada ? '<p class="nota-arquivada">Esta nota está arquivada.</p>' : ''}
    <p class="alerta-nota" role="alert"></p>
    <fieldset class="campo tipos-nota">
      <legend>Tipo</legend>
      <div class="chips">${Object.entries(TIPOS_NOTA).map(([t, nome]) => `<label class="chip"><input type="radio" name="tipo" value="${t}"${base.tipo === t ? ' checked' : ''}><span>${nome}</span></label>`).join('')}</div>
    </fieldset>
    <div class="campo"><label for="nota-dia-${k}">Dia</label><input id="nota-dia-${k}" name="data" type="date" required value="${esc(base.data)}"></div>
    <div class="horas">
      <div class="campo"><label for="nota-entrada-${k}">Hora de entrada</label><input id="nota-entrada-${k}" name="entrada" type="time" value="${esc(base.hora_entrada ?? '')}"></div>
      <div class="campo"><label for="nota-saida-${k}">Hora de saída</label><input id="nota-saida-${k}" name="saida" type="time" value="${esc(base.hora_saida ?? '')}"></div>
    </div>
    <div class="campo nota-minutos"${base.tipo === 'almoco' ? '' : ' hidden'}>
      <label for="nota-minutos-${k}">Quanto tempo trabalhou no almoço</label>
      <select id="nota-minutos-${k}" name="minutos" aria-describedby="nota-minutos-ajuda-${k}">${MINUTOS.map((m) => `<option value="${m}"${m === (base.minutos ?? almocoDoAno(base.data)) ? ' selected' : ''}>${formatoHoras(m)}</option>`).join('')}</select>
      <span class="ajuda" id="nota-minutos-ajuda-${k}">Soma ao banco de horas.</span>
    </div>
    <div class="campo">
      <label for="nota-pessoa-${k}">Quem autorizou ou pediu</label>
      <input id="nota-pessoa-${k}" name="pessoa" type="text" list="nota-pessoas-${k}" autocomplete="off" maxlength="200" value="${esc(base.pessoa ?? '')}">
      <datalist id="nota-pessoas-${k}">${pessoas.map((p) => `<option value="${esc(p)}"></option>`).join('')}</datalist>
    </div>
    <div class="campo"><label for="nota-texto-${k}">Texto</label><textarea id="nota-texto-${k}" name="texto" rows="5" maxlength="10000"></textarea></div>
    <section class="campo anexos-nota" aria-labelledby="nota-anexos-${k}">
      <h3 id="nota-anexos-${k}">Anexos</h3>
      <ul class="anexos-atuais"></ul>
      <ul class="anexos-novos"></ul>
      <details class="anexos-escondidos"><summary></summary><ul></ul></details>
      <label class="botao-sec juntar">Juntar fotografia ou ficheiro<input type="file" accept="${ACCEPT}" multiple></label>
      <p class="ajuda">As fotografias são reduzidas antes de guardar. Ficheiros até 10 MB.</p>
    </section>
    <div class="nota-acoes">
      <button type="submit" class="botao guardar">Guardar</button>
      ${existe ? `<button type="button" class="botao-sec arquivar">${base.arquivada ? 'Tirar do arquivo' : 'Arquivar'}</button>` : ''}
    </div>`;
  form.querySelector('textarea').value = base.texto;

  const alerta = form.querySelector('.alerta-nota');
  const listaAtuais = form.querySelector('.anexos-atuais');
  const listaNovos = form.querySelector('.anexos-novos');
  const escondidos = form.querySelector('.anexos-escondidos');
  const ficheiroInput = form.querySelector('input[type="file"]');
  alerta.textContent = aviso;

  function desenharAnexos() {
    const visiveis = doNota.filter((a) => !ocultosAntes.has(a.id));
    const jaOcultos = doNota.filter((a) => ocultosAntes.has(a.id));
    const linha = (a, { pendente, acao, rotuloAcao }) => `<li data-id="${esc(a.id)}"${pendente ? ' class="pendente"' : ''}>
        <button type="button" class="anexo-nome" data-ver="${esc(a.id)}">${esc(a.nome)}</button>
        <span class="anexo-meta">${esc(pendente ?? [tamanho(a.tamanho), quandoAnexo(a) && `junto a ${dataHora(quandoAnexo(a))}`].filter(Boolean).join(' · '))}</span>
        <button type="button" class="ligacao" data-acao="${acao}" data-id="${esc(a.id)}" aria-label="${esc(`${rotuloAcao} ${a.nome}`)}">${rotuloAcao}</button>
      </li>`;
    listaAtuais.innerHTML = visiveis.map((a) => (ocultos.has(a.id)
      ? linha(a, { pendente: 'Fica escondido ao guardar', acao: 'mostrar', rotuloAcao: 'Desfazer' })
      : linha(a, { acao: 'esconder', rotuloAcao: 'Esconder' }))).join('');
    escondidos.hidden = !jaOcultos.length;
    escondidos.querySelector('summary').textContent = `Anexos escondidos (${jaOcultos.length})`;
    escondidos.querySelector('ul').innerHTML = jaOcultos.map((a) => (ocultos.has(a.id)
      ? linha(a, { acao: 'mostrar', rotuloAcao: 'Voltar a mostrar' })
      : linha(a, { pendente: 'Volta a aparecer ao guardar', acao: 'esconder', rotuloAcao: 'Desfazer' }))).join('');
    listaNovos.innerHTML = novos.map((x) => `<li${x.pronto ? '' : ' class="pendente"'}>
        <span class="anexo-nome">${esc(x.nome)}</span>
        <span class="anexo-meta">${x.pronto ? `${esc(tamanho(x.blob.size))} · novo` : 'A preparar…'}</span>
        <button type="button" class="ligacao" data-tirar="${x.chave}" aria-label="${esc(`Tirar ${x.nome}`)}">Tirar</button>
      </li>`).join('');
  }
  desenharAnexos();

  form.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ver) {
      const a = doNota.find((x) => x.id === b.dataset.ver);
      if (a) abrirAnexo(a);
    } else if (b.dataset.acao === 'esconder') {
      ocultos.add(b.dataset.id);
      desenharAnexos();
      form.querySelector(`[data-acao="mostrar"][data-id="${CSS.escape(b.dataset.id)}"]`)?.focus();
    } else if (b.dataset.acao === 'mostrar') {
      ocultos.delete(b.dataset.id);
      desenharAnexos();
      form.querySelector(`[data-acao="esconder"][data-id="${CSS.escape(b.dataset.id)}"]`)?.focus();
    } else if (b.dataset.tirar) {
      const i = novos.findIndex((x) => String(x.chave) === b.dataset.tirar);
      if (i >= 0) novos.splice(i, 1);
      desenharAnexos();
      ficheiroInput.focus();
    } else if (b.classList.contains('ver-historico')) {
      abrirHistorico(vs, doNota);
    }
  });

  // "Quanto tempo" só no trabalho no almoço.
  form.querySelector('.tipos-nota').addEventListener('change', () => {
    form.querySelector('.nota-minutos').hidden = form.querySelector('input[name="tipo"]:checked')?.value !== 'almoco';
  });

  ficheiroInput.addEventListener('change', () => {
    const erros = [];
    for (const f of ficheiroInput.files) {
      const x = { chave: ++n, nome: f.name || 'anexo', original: f, blob: null, pronto: false };
      novos.push(x);
      preparos.push(reduzirImagem(f).then((blob) => {
        x.blob = blob;
        x.nome = nomeReduzido(f.name || 'anexo', f, blob);
        x.pronto = true;
      }).catch((erro) => {
        // Pode já ter sido tirado com "Tirar" enquanto se preparava.
        const i = novos.indexOf(x);
        if (i >= 0) novos.splice(i, 1);
        const motivo = erro.limite || erro.enorme || erro.tipo ? erro.message : 'Não foi possível ler o ficheiro.';
        erros.push(`${x.nome}: ${motivo.charAt(0).toLowerCase()}${motivo.slice(1)}`);
      }).finally(() => {
        desenharAnexos();
        alerta.textContent = erros.join(' ');
      }));
    }
    ficheiroInput.value = '';
    desenharAnexos();
  });

  const botoes = [...form.querySelectorAll('.nota-acoes button')];
  const ocupado = (sim) => { for (const b of botoes) { b.setAttribute('aria-busy', String(sim)); b.disabled = sim; } };

  // Campos como estão no formulário.
  function lerFormulario(arquivada) {
    const f = form.elements;
    return campos({
      data: f.data.value,
      tipo: form.querySelector('input[name="tipo"]:checked')?.value ?? null,
      hora_entrada: f.entrada.value || null,
      hora_saida: f.saida.value || null,
      minutos: Number(f.minutos.value) || null,
      pessoa: f.pessoa.value,
      texto: f.texto.value,
      arquivada,
      anexos_ocultos: [...ocultos],
    });
  }

  async function gravar({ arquivar = null } = {}) {
    alerta.textContent = '';
    // Arquivar parte da última versão guardada. Com alterações por guardar, não adivinha: pede para decidir.
    if (arquivar != null && (!iguais(lerFormulario(base.arquivada), base) || novos.length)) {
      alerta.textContent = 'Há alterações por guardar. Guarde-as primeiro ou feche a nota sem guardar.';
      return;
    }
    const tipo = form.querySelector('input[name="tipo"]:checked')?.value ?? null;
    const f = form.elements;
    const dia = f.data.value;
    if (!tipo) { alerta.textContent = 'Escolha o tipo de nota.'; form.querySelector('input[name="tipo"]').focus(); return; }
    if (!dataValida(dia)) { alerta.textContent = 'Escolha o dia a que a nota se refere.'; f.data.focus(); return; }
    ocupado(true);
    try {
      await Promise.all(preparos);
      const valores = arquivar != null ? { ...base, arquivada: arquivar } : lerFormulario(base.arquivada);
      const prontos = novos.filter((x) => x.pronto);
      if (existe && iguais(valores, base) && !prontos.length) { folha.fechar(); return; }

      // O caminho do anexo precisa da sessão: resolve-se antes de gravar a primeira linha.
      let quem = null;
      try {
        if (prontos.length) quem = await estado.idPessoa();
      } catch (erro) {
        console.error(erro);
        alerta.textContent = 'Não foi possível preparar os anexos. Nada foi guardado.';
        return;
      }
      const versaoId = crypto.randomUUID();
      const ops = [];
      if (!notaGravada) ops.push({ tabela: 'notas', tipo: 'insert', linha: { id: notaId } });
      ops.push({ tabela: 'nota_versoes', tipo: 'insert', linha: { id: versaoId, nota_id: notaId, ...valores } });
      for (const x of prontos) {
        ops.push(opAnexo({ quem, original: x.original, blob: x.blob, nome: x.nome, ligacao: { nota_id: notaId, versao_id: versaoId } }));
      }
      try {
        await estado.sync.aplicarVarias(ops);
      } catch (erro) {
        console.error(erro);
        // Cada linha vai na sua transação: vê-se o que ficou.
        const [ns, vss] = await Promise.all([estado.local.ler('notas'), estado.local.ler('nota_versoes')]).catch(() => [[], []]);
        notaGravada = notaGravada || ns.some((x) => x.id === notaId);
        if (vss.some((v) => v.id === versaoId)) {
          // A versão ficou; algum anexo não. Volta a abrir a nota como está guardada.
          folha.fechar();
          estado.sincronizar();
          abrirNota(notaId, { aviso: 'A nota ficou guardada, mas um anexo não. Junte-o outra vez.' });
          return;
        }
        alerta.textContent = ERRO_GRAVAR;
        return;
      }
      folha.fechar();
      estado.sincronizar();
    } finally {
      if (form.isConnected) ocupado(false);
    }
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); gravar(); });
  form.querySelector('.arquivar')?.addEventListener('click', () => gravar({ arquivar: !base.arquivada }));

  const folha = abrirFolha(form, {
    titulo: existe ? `Nota de ${diaEMes(base.data)}` : 'Nova nota',
    // Esc, tocar fora ou arrastar com alterações por guardar: pergunta antes de as descartar.
    sujo: () => novos.length > 0 || !iguais(lerFormulario(base.arquivada), base),
  });
  return folha;
}
