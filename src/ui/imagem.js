// Anexos: fotografias reduzidas no aparelho antes de guardar (lado maior 2000 px, JPEG 0,85);
// PDFs passam intactos; outros tipos são recusados. Nada com mais de 10 MB fica guardado.

import { caminhoAnexo } from '../dados/local.js';

export const LIMITE = 10 * 1024 * 1024;
export const LIMITE_ENTRADA = 50 * 1024 * 1024; // fotografias antes de reduzir
export const LIMITE_PIXEIS = 40_000_000;
export const MENSAGEM_LIMITE = 'O ficheiro tem mais de 10 MB. Escolha um mais pequeno.';
export const MENSAGEM_ENORME = 'A fotografia é grande demais (mais de 50 MB ou de 40 megapíxeis). Escolha uma mais pequena.';
export const MENSAGEM_TIPO = 'Este tipo de ficheiro não é aceite. Escolha uma fotografia (JPEG, PNG, HEIC ou WebP) ou um PDF.';
const QUALIDADE = 0.85;

// Só fotografias (raster) e PDF. Nada que o browser possa executar (SVG, HTML…): um anexo aberto
// noutra janela a partir do aparelho fica na origem da app e leria a sessão.
export const TIPOS_IMAGEM = ['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp'];
export const TIPOS_ACEITES = [...TIPOS_IMAGEM, 'application/pdf'];
export const ACCEPT = TIPOS_ACEITES.join(',');

const grande = () => Object.assign(new Error(MENSAGEM_LIMITE), { limite: true });
const enorme = () => Object.assign(new Error(MENSAGEM_ENORME), { enorme: true });
const recusado = () => Object.assign(new Error(MENSAGEM_TIPO), { tipo: true });

// Tipo efetivo: alguns browsers dão HEIC sem tipo; vê-se pela extensão.
export function tipoDe(ficheiro) {
  const t = (ficheiro.type ?? '').toLowerCase();
  if (t) return t === 'image/jpg' ? 'image/jpeg' : t;
  const ext = (ficheiro.name ?? '').toLowerCase().split('.').pop();
  return { heic: 'image/heic', heif: 'image/heif' }[ext] ?? '';
}

// Op da fila para um anexo novo (notas, recibo, licenças e pagamentos montam-na só aqui).
// quem: user_id (caminho no Storage); original: o ficheiro escolhido; blob: o que fica guardado
// (a fotografia reduzida ou o próprio ficheiro); ligacao: { nota_id, versao_id }, { recibo_ano,
// recibo_mes }, { licenca_id } ou { pagamento_id }. O tipo vem do que fica guardado e, se faltar,
// do original (um HEIC sem tipo reconhece-se pela extensão).
export function opAnexo({ quem, original, blob, nome, ligacao = {}, id = crypto.randomUUID() }) {
  return {
    tabela: 'anexos',
    tipo: 'insert',
    ficheiro: blob,
    linha: {
      id, nota_id: null, versao_id: null, recibo_ano: null, recibo_mes: null, licenca_id: null, pagamento_id: null, ...ligacao,
      caminho: caminhoAnexo(quem, id, nome), nome, tipo_mime: blob.type || tipoDe(original ?? blob) || 'application/octet-stream', tamanho: blob.size,
    },
  };
}

// Largura e altura lidas do cabeçalho (sem desenhar a imagem). null se o browser não souber ler.
function medirPadrao(blob) {
  if (typeof Image !== 'function') return Promise.resolve(null);
  return new Promise((ok) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    const fim = (r) => { URL.revokeObjectURL(url); ok(r); };
    img.onload = () => fim({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => fim(null);
    img.src = url;
  });
}

// Medidas que cabem num quadrado de `lado` px, sem crescer e sem mudar a proporção.
export function medidas(largura, altura, lado) {
  const f = Math.min(1, lado / Math.max(largura, altura));
  return { largura: Math.max(1, Math.round(largura * f)), altura: Math.max(1, Math.round(altura * f)) };
}

// imageOrientation: a fotografia fica de pé como foi tirada (orientação EXIF).
const decodificarPadrao = (blob) => createImageBitmap(blob, { imageOrientation: 'from-image' });

function telaPadrao(w, h) {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.convertToBlob = ({ type, quality }) => new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('toBlob falhou'))), type, quality));
  return c;
}

// Fotografia → JPEG reduzido. PDF → o mesmo objeto. Outros tipos (SVG, HTML, …) → recusados.
// Imagem que o browser não sabe ler (ex.: HEIC fora do Safari) → a original, se couber.
// `opcoes` serve aos testes para simular o descodificador e a tela.
export async function reduzirImagem(ficheiro, lado = 2000, { decodificar = decodificarPadrao, criarTela = telaPadrao, medir = medirPadrao } = {}) {
  const tipo = tipoDe(ficheiro);
  if (!TIPOS_ACEITES.includes(tipo)) throw recusado();
  if (tipo === 'application/pdf') {
    if (ficheiro.size > LIMITE) throw grande();
    return ficheiro;
  }
  // Antes de descodificar: nada de ficheiros ou imagens enormes (a memória do telemóvel não chega).
  if (ficheiro.size > LIMITE_ENTRADA) throw enorme();
  const dim = await medir(ficheiro).catch(() => null);
  if (dim && dim.width * dim.height > LIMITE_PIXEIS) throw enorme();
  let imagem;
  try {
    imagem = await decodificar(ficheiro);
  } catch {
    if (ficheiro.size > LIMITE) throw grande();
    return ficheiro;
  }
  try {
    const { largura, altura } = medidas(imagem.width, imagem.height, lado);
    const tela = criarTela(largura, altura);
    const ctx = tela.getContext('2d');
    // Fundo branco: o JPEG não tem transparência (ficaria preto).
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, largura, altura);
    ctx.drawImage(imagem, 0, 0, largura, altura);
    const jpeg = await tela.convertToBlob({ type: 'image/jpeg', quality: QUALIDADE });
    if (jpeg.size > LIMITE) throw grande();
    return jpeg;
  } finally {
    imagem.close?.();
  }
}

// Nome a guardar: se o ficheiro passou a JPEG, a extensão passa a .jpg.
export function nomeReduzido(nome, original, final) {
  const base = nome || 'fotografia';
  if (final === original || final.type !== 'image/jpeg' || original.type === 'image/jpeg') return base;
  const ponto = base.lastIndexOf('.');
  return `${ponto > 0 ? base.slice(0, ponto) : base}.jpg`;
}
