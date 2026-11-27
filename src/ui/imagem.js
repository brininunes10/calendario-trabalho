// Anexos: fotografias reduzidas no aparelho antes de guardar (lado maior 2000 px, JPEG 0,85);
// PDFs e outros ficheiros passam intactos. Nada com mais de 10 MB fica guardado.

export const LIMITE = 10 * 1024 * 1024;
export const MENSAGEM_LIMITE = 'O ficheiro tem mais de 10 MB. Escolha um mais pequeno.';
const QUALIDADE = 0.85;

const grande = () => Object.assign(new Error(MENSAGEM_LIMITE), { limite: true });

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

// Fotografia → JPEG reduzido. PDF (ou outro ficheiro que não é imagem) → o mesmo objeto.
// Imagem que o browser não sabe ler (ex.: HEIC fora do Safari) → a original, se couber.
// `opcoes` serve aos testes para simular o descodificador e a tela.
export async function reduzirImagem(ficheiro, lado = 2000, { decodificar = decodificarPadrao, criarTela = telaPadrao } = {}) {
  const tipo = ficheiro.type ?? '';
  // SVG é um desenho vetorial (pequeno e nítido): fica como está.
  if (!tipo.startsWith('image/') || tipo === 'image/svg+xml') {
    if (ficheiro.size > LIMITE) throw grande();
    return ficheiro;
  }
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
