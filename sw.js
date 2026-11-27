// Service worker: a app abre sem rede.
// - Ficheiros da app e abrir a app (mesma origem): rede primeiro; o que veio da rede fica na cache
//   e serve quando não há rede. Assim uma publicação nova chega logo, sem mudar nada aqui.
// - Cliente do Supabase na CDN (versão fixa no endereço, nunca muda): cache primeiro.
// - API e ficheiros do Supabase: o service worker não lhes toca (os dados vivem no IndexedDB).

const CACHE = 'ponto-v2';
const INICIO = ['./', 'index.html'];

self.addEventListener('install', (e) => {
  // Tolerante: se um pedido falhar, a instalação segue (o resto entra na cache ao ser usado).
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.allSettled(INICIO.map((u) => c.add(u))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n.startsWith('ponto-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

async function redePrimeiro(pedido, chave) {
  const cache = await caches.open(CACHE);
  try {
    const resposta = await fetch(pedido);
    if (resposta.ok) await cache.put(chave, resposta.clone());
    return resposta;
  } catch (erro) {
    const guardado = await cache.match(chave);
    if (guardado) return guardado;
    throw erro;
  }
}

async function cachePrimeiro(pedido) {
  const cache = await caches.open(CACHE);
  const guardado = await cache.match(pedido);
  if (guardado) return guardado;
  const resposta = await fetch(pedido);
  if (resposta.ok) await cache.put(pedido, resposta.clone());
  return resposta;
}

self.addEventListener('fetch', (e) => {
  const pedido = e.request;
  if (pedido.method !== 'GET') return;
  const url = new URL(pedido.url);
  if (url.origin === self.location.origin) {
    // Abrir a app (com ou sem ?demo, ?hoje=…) guarda-se sempre como o mesmo index.html.
    const chave = pedido.mode === 'navigate' ? new URL('index.html', self.registration.scope).href : pedido;
    e.respondWith(redePrimeiro(pedido, chave));
    return;
  }
  if (url.hostname === 'cdn.jsdelivr.net' && /@\d+\.\d+\.\d+/.test(url.pathname)) {
    e.respondWith(cachePrimeiro(pedido));
  }
  // Tudo o resto (Supabase): pela rede, sem passar por aqui.
});
