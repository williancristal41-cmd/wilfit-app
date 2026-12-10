/* WilFit: (1) guarda as fotos leves dos exercícios; (2) deixa o app abrir mesmo com internet ruim ou sem sinal.
   O app sempre tenta a versão mais nova da rede primeiro. */
const FOTOS = "wilfit-fotos-v1", CASCA = "wilfit-app-v1", GIFS = "wilfit-gifs-v1";
const RAIZ = new URL("./", self.location).href;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== FOTOS && k !== CASCA && k !== GIFS) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("fetch", e => {
  const rq = e.request, u = new URL(rq.url);
  if (rq.method !== "GET") return;
  /* GIFs dos exercícios (Supabase): guardados no aparelho depois da 1ª vez, abrem na hora */
  if (u.hostname.endsWith(".supabase.co") && u.pathname.includes("/object/public/") && u.pathname.includes("/app/") && u.pathname.endsWith(".webp")) {
    e.respondWith(caches.open(GIFS).then(async c => {
      const salvo = await c.match(u.href);
      if (salvo) return salvo;
      try {
        const r = await fetch(u.href, { mode: "cors", credentials: "omit" });
        if (r.ok && r.type !== "opaque") c.put(u.href, r.clone());
        return r;
      } catch (x) { return fetch(rq); }
    }));
    return;
  }
  if (u.origin !== self.location.origin) return;
  /* página do app: rede primeiro; se a rede demorar mais de 4 s ou falhar, abre a última versão guardada */
  if (rq.mode === "navigate" && u.href.startsWith(RAIZ)) {
    e.respondWith((async () => {
      const c = await caches.open(CASCA);
      const rede = fetch(rq.url, { cache: "no-cache" }).then(r => { if (r.ok) c.put(RAIZ, r.clone()); return r; });
      const salvo = await c.match(RAIZ);
      if (!salvo) return rede;
      return Promise.race([rede, new Promise(ok => setTimeout(() => ok(salvo), 4000))]).catch(() => salvo);
    })());
    return;
  }
  if (!/\/img\/(p|m|g)\/[^/]+\.webp$/.test(u.pathname)) return;
  e.respondWith(caches.open(FOTOS).then(async c => {
    const salvo = await c.match(rq);
    if (salvo) return salvo;
    const r = await fetch(rq);
    if (r.ok) c.put(rq, r.clone());
    return r;
  }));
});

/* Notificação de cadastro novo (para o admin) */
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || "WilFit", {
    body: d.body || "Há cadastros aguardando aprovação.",
    tag: d.tag || "wilfit", renotify: true,
    icon: "icons/icon-192.png", badge: "icons/icon-192.png",
    data: { url: new URL(d.url || "./?adm=1", RAIZ).href }
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const alvo = (e.notification.data && e.notification.data.url) || RAIZ + "?adm=1";
  e.waitUntil((async () => {
    const L = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of L) if (c.url.startsWith(RAIZ)) { await c.focus(); return c.navigate(alvo).catch(() => {}); }
    return self.clients.openWindow(alvo);
  })());
});
