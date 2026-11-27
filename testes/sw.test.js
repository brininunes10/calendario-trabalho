// O service worker com self, caches e fetch falsos: abrir a app com a rede lenta.
import { test, expect, vi, beforeEach, afterEach } from 'vitest';

const ESCOPO = 'https://exemplo.test/ponto/';
let ouvintes;
let guardados;
let respostaDaRede;

function respostaFalsa(texto) {
  return { ok: true, texto, clone() { return this; } };
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  ouvintes = {};
  guardados = new Map();
  const cache = {
    put: async (k, r) => { guardados.set(String(k), r); },
    match: async (k) => guardados.get(String(k)),
    add: async () => {},
  };
  vi.stubGlobal('self', {
    addEventListener: (nome, fn) => { ouvintes[nome] = fn; },
    location: { origin: 'https://exemplo.test' },
    registration: { scope: ESCOPO },
  });
  vi.stubGlobal('caches', { open: async () => cache, keys: async () => [] });
  vi.stubGlobal('fetch', vi.fn(() => respostaDaRede));
  await import('../sw.js');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function abrirApp() {
  let resposta;
  const esperas = [];
  ouvintes.fetch({
    request: { method: 'GET', url: `${ESCOPO}?demo`, mode: 'navigate' },
    respondWith: (p) => { resposta = p; },
    waitUntil: (p) => { esperas.push(p); },
  });
  return { resposta, esperas };
}

test('rede lenta ao abrir a app: ao fim de 3 s serve a cópia guardada e guarda a nova quando chegar', async () => {
  guardados.set(`${ESCOPO}index.html`, respostaFalsa('antiga'));
  let chegar;
  respostaDaRede = new Promise((ok) => { chegar = ok; });
  const { resposta, esperas } = abrirApp();
  let servida = null;
  resposta.then((r) => { servida = r; });
  await vi.advanceTimersByTimeAsync(2900);
  expect(servida).toBeNull();
  await vi.advanceTimersByTimeAsync(200);
  expect(servida.texto).toBe('antiga');
  chegar(respostaFalsa('nova'));
  await Promise.all(esperas);
  expect(guardados.get(`${ESCOPO}index.html`).texto).toBe('nova');
});

test('rede rápida: serve a resposta da rede', async () => {
  guardados.set(`${ESCOPO}index.html`, respostaFalsa('antiga'));
  respostaDaRede = Promise.resolve(respostaFalsa('nova'));
  const { resposta } = abrirApp();
  expect((await resposta).texto).toBe('nova');
});

test('sem cópia guardada: espera pela rede, mesmo lenta', async () => {
  let chegar;
  respostaDaRede = new Promise((ok) => { chegar = ok; });
  const { resposta } = abrirApp();
  let servida = null;
  resposta.then((r) => { servida = r; });
  await vi.advanceTimersByTimeAsync(5000);
  expect(servida).toBeNull();
  chegar(respostaFalsa('nova'));
  await vi.advanceTimersByTimeAsync(0);
  expect(servida.texto).toBe('nova');
});

test('sem rede: serve a cópia guardada', async () => {
  guardados.set(`${ESCOPO}index.html`, respostaFalsa('antiga'));
  respostaDaRede = Promise.reject(new TypeError('Failed to fetch'));
  const { resposta } = abrirApp();
  expect((await resposta).texto).toBe('antiga');
});
