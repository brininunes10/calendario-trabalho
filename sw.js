// Service worker: guarda a app para abrir sem rede.
// - Ficheiros da app (mesma origem): cache primeiro; o que não estiver na lista entra na cache ao ser pedido.
// - Cliente do Supabase na CDN (versão fixa no endereço): cache primeiro.
// - API e ficheiros do Supabase: sempre pela rede (os dados vivem no IndexedDB, não aqui).
// Mudar VERSAO a cada publicação: a cache antiga é apagada e a app nova é descarregada.

const VERSAO = 'ponto-v1';
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'estilos/tokens.css',
  'estilos/app.css',
  'icones/icone.svg',
  'icones/icone-180.png',
  'icones/icone-192.png',
  'icones/icone-512.png',
  'src/app.js',
  'src/ui/entrar.js',
  'src/ui/folha.js',
  'src/dados/local.js',
  'src/dados/sync.js',
  'src/dados/remoto.js',
  'src/dados/demo.js',
  'src/logica/formato.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n.startsWith('ponto-') && n !== VERSAO).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

async function cachePrimeiro(pedido, chave = pedido) {
  const cache = await caches.open(VERSAO);
  const guardado = await cache.match(chave);
  if (guardado) return guardado;
  const resposta = await fetch(pedido);
  if (resposta.ok) cache.put(chave, resposta.clone());
  return resposta;
}

self.addEventListener('fetch', (e) => {
  const pedido = e.request;
  if (pedido.method !== 'GET') return;
  const url = new URL(pedido.url);
  if (url.origin === self.location.origin) {
    // Abrir a app (com ou sem ?demo, #...) é sempre o mesmo index.html.
    if (pedido.mode === 'navigate') {
      e.respondWith(cachePrimeiro(pedido, new URL('index.html', self.registration.scope).href));
      return;
    }
    e.respondWith(cachePrimeiro(pedido));
    return;
  }
  if (url.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(cachePrimeiro(pedido));
  }
  // Tudo o resto (Supabase): o browser trata, pela rede.
});
