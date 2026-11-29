import { test, expect } from 'vitest';
import { reduzirImagem, medidas, nomeReduzido, tipoDe, opAnexo, LIMITE, LIMITE_ENTRADA, ACCEPT } from '../src/ui/imagem.js';

// Descodificador e tela simulados: guardam o que lhes pedem.
function simulacao(largura, altura, { falha = false } = {}) {
  const pedido = {};
  return {
    pedido,
    medir: async () => (falha ? null : { width: largura, height: altura }),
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
  const s = simulacao(6000, 4500);
  const r = await reduzirImagem(new Blob([new Uint8Array(LIMITE + 1)], { type: 'image/jpeg' }), 2000, s);
  expect(r.type).toBe('image/jpeg');
  expect(s.pedido.tela).toEqual({ w: 2000, h: 1500 });
});

test('SVG, HTML e outros tipos são recusados (poderiam correr código na origem da app)', async () => {
  for (const type of ['image/svg+xml', 'text/html', 'image/gif', 'application/octet-stream', '']) {
    const s = simulacao(1, 1);
    await expect(reduzirImagem(new Blob(['<svg onload="alert(1)"/>'], { type }), 2000, s)).rejects.toThrow('Este tipo de ficheiro não é aceite');
    expect(s.pedido.tela).toBeUndefined();
  }
  expect(ACCEPT).toBe('image/jpeg,image/png,image/heic,image/heif,image/webp,application/pdf');
});

test('HEIC sem tipo reconhece-se pela extensão', () => {
  expect(tipoDe(new File(['x'], 'IMG_1.HEIC'))).toBe('image/heic');
  expect(tipoDe(new File(['x'], 'x.svg'))).toBe('');
  expect(tipoDe(new Blob(['x'], { type: 'image/jpg' }))).toBe('image/jpeg');
});

test('fotografia com mais de 50 MB ou mais de 40 megapíxeis é recusada antes de descodificar', async () => {
  const s1 = simulacao(2000, 1000);
  let decodificou = false;
  s1.decodificar = async () => { decodificou = true; return { width: 1, height: 1 }; };
  await expect(reduzirImagem(new Blob([new Uint8Array(LIMITE_ENTRADA + 1)], { type: 'image/jpeg' }), 2000, s1)).rejects.toThrow('mais de 50 MB ou de 40 megapíxeis');
  const s2 = simulacao(8000, 5001);
  s2.decodificar = s1.decodificar;
  await expect(reduzirImagem(new Blob(['x'], { type: 'image/png' }), 2000, s2)).rejects.toThrow('40 megapíxeis');
  expect(decodificou).toBe(false);
  // 8000 × 5000 = 40 MP: ainda passa.
  expect((await reduzirImagem(new Blob(['x'], { type: 'image/png' }), 2000, simulacao(8000, 5000))).type).toBe('image/jpeg');
});

test('nomeReduzido troca a extensão para .jpg só quando o ficheiro mudou', () => {
  const jpeg = new Blob(['x'], { type: 'image/jpeg' });
  const png = new Blob(['x'], { type: 'image/png' });
  expect(nomeReduzido('Declaração.PNG', png, jpeg)).toBe('Declaração.jpg');
  expect(nomeReduzido('IMG_0001', png, jpeg)).toBe('IMG_0001.jpg');
  expect(nomeReduzido('atestado.pdf', png, png)).toBe('atestado.pdf');
  expect(nomeReduzido('', png, jpeg)).toBe('fotografia.jpg');
});

test('opAnexo: HEIC sem tipo (fica a original) guarda-se como image/heic, não octet-stream', () => {
  const heic = new File(['x'], 'Foto.HEIC', { type: '' });
  const op = opAnexo({ quem: 'u', id: 'a1', original: heic, blob: heic, nome: 'Foto.HEIC', ligacao: { nota_id: 'n', versao_id: 'v' } });
  expect(op).toEqual({
    tabela: 'anexos',
    tipo: 'insert',
    ficheiro: heic,
    linha: {
      id: 'a1', nota_id: 'n', versao_id: 'v', recibo_ano: null, recibo_mes: null, licenca_id: null, pagamento_id: null,
      caminho: 'u/a1.heic', nome: 'Foto.HEIC', tipo_mime: 'image/heic', tamanho: 1,
    },
  });
});

test('opAnexo: tipo do ficheiro guardado primeiro; sem nenhum, octet-stream; id novo por omissão', () => {
  const jpeg = new Blob(['xy'], { type: 'image/jpeg' });
  const op = opAnexo({ quem: 'u', original: new File(['x'], 'a.heic'), blob: jpeg, nome: 'a.jpg', ligacao: { recibo_ano: 2026, recibo_mes: 3 } });
  expect(op.linha).toMatchObject({ recibo_ano: 2026, recibo_mes: 3, nota_id: null, tipo_mime: 'image/jpeg', tamanho: 2 });
  expect(op.linha.id).toMatch(/^[0-9a-f-]{36}$/);
  expect(op.linha.caminho).toBe(`u/${op.linha.id}.jpg`);
  const nada = new Blob(['x']);
  expect(opAnexo({ quem: 'u', original: nada, blob: nada, nome: 'x' }).linha.tipo_mime).toBe('application/octet-stream');
});
