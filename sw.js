/* Guatemala 2027: fa funzionare la pagina senza rete quando si apre dall'icona.
   Tocca solo i file elencati qui sotto, nella sua cartella. Ogni altra pagina dello stesso sito viene ignorata.
   Per una nuova revisione basta caricare index.html: questo file non cambia. */
const BASE = self.registration.scope;
const DEPOSITO = 'guatemala2027|' + BASE;
const PAGINA = new URL('index.html', BASE).href;
const ALTRI = ['manifest.json', 'icona-192.png', 'icona-512.png', 'icona-iphone.png'].map(f => new URL(f, BASE).href);
const pulito = u => { const x = new URL(u); return x.origin + x.pathname; };
const attesa = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('lenta')), ms))]);

// legge tutto il file prima di salvarlo: una scaricata a meta' non sostituisce mai la copia buona
async function salva(c, chiave, r) {
  const corpo = await r.blob();
  const testa = {};
  for (const n of ['Content-Type', 'ETag']) if (r.headers.get(n)) testa[n] = r.headers.get(n);
  const copia = new Response(corpo, { status: 200, headers: testa });
  await c.put(chiave, copia.clone());
  return copia;
}

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil((async () => {
    const c = await caches.open(DEPOSITO);
    const r = await fetch(PAGINA);
    if (!r.ok) throw new Error('pagina non trovata');
    await salva(c, PAGINA, r);
    await Promise.all(ALTRI.map(async u => { try { const x = await fetch(u); if (x.ok) await salva(c, u, x); } catch (_) {} }));
  })());
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

async function pagina(e) {
  const c = await caches.open(DEPOSITO), vecchia = await c.match(PAGINA);
  if (!vecchia) return fetch(e.request);
  const segno = vecchia.headers.get('ETag');
  const domanda = fetch(PAGINA, { cache: 'no-store', headers: segno ? { 'If-None-Match': segno } : {} });
  // se la revisione e' la stessa il server risponde 304 e non si riscarica niente
  const nuova = domanda.then(r => r.status === 200 && /html/.test(r.headers.get('Content-Type') || '') ? salva(c, PAGINA, r) : null);
  e.waitUntil(nuova.catch(() => {}));
  try {
    await attesa(domanda, 5000);
    return (await attesa(nuova, 20000)) || vecchia;
  } catch (_) { return vecchia; }
}
async function altro(e) {
  const c = await caches.open(DEPOSITO), u = pulito(e.request.url);
  try { const r = await attesa(fetch(e.request), 5000); if (r.ok) { const k = r.clone(); e.waitUntil(salva(c, u, k)); } return r; }
  catch (_) { return (await c.match(u)) || Response.error(); }
}
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = pulito(e.request.url);
  if (u === BASE || u === PAGINA) { if (e.request.mode === 'navigate') e.respondWith(pagina(e)); }
  else if (ALTRI.includes(u)) e.respondWith(altro(e));
});
