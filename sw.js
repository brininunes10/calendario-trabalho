// Service worker: a app abre sem rede.
// - Ficheiros da app e abrir a app (mesma origem): rede primeiro; o que veio da rede fica na cache
//   e serve quando não há rede. Assim uma publicação nova chega logo, sem mudar nada aqui.
// - Cliente do Supabase na CDN (versão fixa no endereço, nunca muda): cache primeiro.
//   Ao abrir a app, se a rede demorar mais de 3 s, serve a cópia guardada (e a resposta da rede,
//   quando chegar, fica na cache para a próxima vez).
// - API e ficheiros do Supabase: o service worker não lhes toca (os dados vivem no IndexedDB).
// - Primeira visita: o que a página carregou antes de ele a controlar chega numa mensagem
//   ({ guardar: [endereços] }) e é guardado aqui, se for da app ou do supabase-js com versão fixa.
//
// VERSAO: só é preciso mudar se este ficheiro mudar de forma que obrigue a deitar fora a cache antiga.

const VERSAO = 2;
const CACHE = `ponto-v${VERSAO}`;
const ESPERA_NAVEGACAO_MS = 3000;
const INICIO = ['./', 'index.html', 'config.js'];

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

// esperaMs: ao fim deste tempo sem resposta, serve a cópia guardada (se houver); a rede continua
// e o que trouxer fica na cache (aoTerminar = e.waitUntil, para o service worker não parar antes).
async function redePrimeiro(pedido, chave, { esperaMs = 0, aoTerminar } = {}) {
  const cache = await caches.open(CACHE);
  // no-cache: revalida com o servidor (ETag) em vez de usar a cache HTTP do navegador, para uma
  // publicação nova não chegar a meias (app.js novo com um util.js antigo).
  const rede = fetch(pedido, { cache: 'no-cache' }).then(async (resposta) => {
    if (resposta.ok) await cache.put(chave, resposta.clone());
    return resposta;
  });
  aoTerminar?.(rede.catch(() => {}));
  let relogio;
  const lenta = esperaMs > 0 && new Promise((ok) => { relogio = setTimeout(ok, esperaMs); })
    .then(() => cache.match(chave))
    .then((guardado) => guardado ?? rede); // sem cópia guardada, espera pela rede
  try {
    return await (lenta ? Promise.race([rede, lenta]) : rede);
  } catch (erro) {
    const guardado = await cache.match(chave);
    if (guardado) return guardado;
    throw erro;
  } finally {
    clearTimeout(relogio);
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

const daCdn = (url) => url.hostname === 'cdn.jsdelivr.net' && /@\d+\.\d+\.\d+/.test(url.pathname);

function guardavel(u) {
  if (typeof u !== 'string') return false;
  let url;
  try { url = new URL(u); } catch { return false; }
  return url.origin === self.location.origin || daCdn(url);
}

self.addEventListener('message', (e) => {
  const urls = Array.isArray(e.data?.guardar) ? e.data.guardar.filter(guardavel) : [];
  if (!urls.length) return;
  // Só o que ainda não está guardado; um pedido que falhe não impede os outros.
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(urls.map(async (u) => {
    if (!(await c.match(u))) await c.add(u);
  }))));
});

self.addEventListener('fetch', (e) => {
  const pedido = e.request;
  if (pedido.method !== 'GET') return;
  const url = new URL(pedido.url);
  if (url.origin === self.location.origin) {
    // Abrir a app (com ou sem ?demo, ?hoje=…) guarda-se sempre como o mesmo index.html.
    const navegar = pedido.mode === 'navigate';
    const chave = navegar ? new URL('index.html', self.registration.scope).href : pedido;
    e.respondWith(redePrimeiro(pedido, chave, navegar ? { esperaMs: ESPERA_NAVEGACAO_MS, aoTerminar: (p) => e.waitUntil(p) } : {}));
    return;
  }
  if (daCdn(url)) {
    e.respondWith(cachePrimeiro(pedido));
  }
  // Tudo o resto (Supabase): pela rede, sem passar por aqui.
});

// ---------- Lembretes (notificações da Edge Function "lembretes") ----------
// A mensagem traz { titulo, corpo, etiqueta }. A etiqueta substitui uma notificação igual ainda à vista.
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data?.json() ?? {}; } catch { m = { corpo: e.data?.text() ?? '' }; }
  e.waitUntil(self.registration.showNotification(m.titulo || 'Calendário', {
    body: m.corpo || '',
    icon: 'icones/icone-192.png',
    badge: 'icones/icone-192.png',
    tag: m.etiqueta || 'calendario',
    lang: 'pt-PT',
  }));
});

// Tocar na notificação abre a app (ou volta a uma janela já aberta).
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const aberta = janelas.find((j) => new URL(j.url).origin === self.location.origin);
    if (aberta) return aberta.focus();
    return self.clients.openWindow(new URL('./', self.registration.scope).href);
  })());
});
