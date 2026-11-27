import { test, expect } from 'vitest';
import { reduzirImagem, medidas, nomeReduzido, LIMITE } from '../src/ui/imagem.js';

// Descodificador e tela simulados: guardam o que lhes pedem.
function simulacao(largura, altura, { falha = false } = {}) {
  const pedido = {};
  return {
    pedido,
    decodificar: async () => {
      if (falha) throw new Error('formato desconhecido');
      return { width: largura, height: altura, close() { pedido.fechada = true; } };
    },
    criarTela: (w, h) => {
      pedido.tela = { w, h };
      return {
        getContext: () => ({
          set fillStyle(v) { pedido.fundo = v; },
          fillRect() {},
          drawImage: (_img, x, y, w2, h2) => { pedido.desenho = { x, y, w: w2, h: h2 }; },
        }),
        convertToBlob: async ({ type, quality }) => { pedido.tipo = type; pedido.qualidade = quality; return new Blob(['jpeg'], { type }); },
      };
    },
  };
}

test('medidas mantém a proporção e o lado maior até ao limite', () => {
  expect(medidas(4032, 3024, 2000)).toEqual({ largura: 2000, altura: 1500 });
  expect(medidas(3024, 4032, 2000)).toEqual({ largura: 1500, altura: 2000 });
  expect(medidas(1200, 800, 2000)).toEqual({ largura: 1200, altura: 800 });
  expect(medidas(5000, 7, 2000)).toEqual({ largura: 2000, altura: 3 });
  expect(medidas(7, 5000, 2000)).toEqual({ largura: 3, altura: 2000 });
  expect(medidas(1, 5000, 2000)).toEqual({ largura: 1, altura: 2000 });
});

test('reduzirImagem: fotografia grande passa a JPEG 0,85 com o lado maior em 2000', async () => {
  const s = simulacao(4032, 3024);
  const foto = new Blob([new Uint8Array(3000)], { type: 'image/png' });
  const r = await reduzirImagem(foto, 2000, s);
  expect(r.type).toBe('image/jpeg');
  expect(s.pedido).toMatchObject({ tela: { w: 2000, h: 1500 }, desenho: { x: 0, y: 0, w: 2000, h: 1500 }, tipo: 'image/jpeg', qualidade: 0.85, fechada: true });
  // Fundo branco: uma imagem com transparência não fica preta em JPEG.
  expect(s.pedido.fundo).toBe('#ffffff');
});

test('reduzirImagem: lado por omissão é 2000 e imagens pequenas não crescem', async () => {
  const s = simulacao(800, 1200);
  await reduzirImagem(new Blob(['x'], { type: 'image/jpeg' }), undefined, s);
  expect(s.pedido.tela).toEqual({ w: 800, h: 1200 });
});

test('PDF passa intacto (o mesmo objeto)', async () => {
  const s = simulacao(1, 1);
  const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
  expect(await reduzirImagem(pdf, 2000, s)).toBe(pdf);
  expect(s.pedido.tela).toBeUndefined();
});

test('recusa mais de 10 MB com mensagem', async () => {
  const grande = new Blob([new Uint8Array(LIMITE + 1)], { type: 'application/pdf' });
  await expect(reduzirImagem(grande, 2000, simulacao(1, 1))).rejects.toThrow('O ficheiro tem mais de 10 MB. Escolha um mais pequeno.');
  // No limite exato ainda passa.
  const justo = new Blob([new Uint8Array(LIMITE)], { type: 'application/pdf' });
  expect(await reduzirImagem(justo, 2000, simulacao(1, 1))).toBe(justo);
});

test('imagem que o browser não sabe ler (HEIC): fica a original se tiver até 10 MB', async () => {
  const heic = new Blob([new Uint8Array(500)], { type: 'image/heic' });
  expect(await reduzirImagem(heic, 2000, simulacao(1, 1, { falha: true }))).toBe(heic);
  const grande = new Blob([new Uint8Array(LIMITE + 1)], { type: 'image/heic' });
  await expect(reduzirImagem(grande, 2000, simulacao(1, 1, { falha: true }))).rejects.toThrow('mais de 10 MB');
});

test('fotografia com mais de 10 MB que reduz bem é aceite', async () => {
  const s = simulacao(8000, 6000);
  const r = await reduzirImagem(new Blob([new Uint8Array(LIMITE + 1)], { type: 'image/jpeg' }), 2000, s);
  expect(r.type).toBe('image/jpeg');
  expect(s.pedido.tela).toEqual({ w: 2000, h: 1500 });
});

test('SVG passa intacto (desenho vetorial)', async () => {
  const svg = new Blob(['<svg/>'], { type: 'image/svg+xml' });
  expect(await reduzirImagem(svg, 2000, simulacao(1, 1))).toBe(svg);
});

test('nomeReduzido troca a extensão para .jpg só quando o ficheiro mudou', () => {
  const jpeg = new Blob(['x'], { type: 'image/jpeg' });
  const png = new Blob(['x'], { type: 'image/png' });
  expect(nomeReduzido('Declaração.PNG', png, jpeg)).toBe('Declaração.jpg');
  expect(nomeReduzido('IMG_0001', png, jpeg)).toBe('IMG_0001.jpg');
  expect(nomeReduzido('atestado.pdf', png, png)).toBe('atestado.pdf');
  expect(nomeReduzido('', png, jpeg)).toBe('fotografia.jpg');
});
