/* Sistema de OS · Deltatechphb — service worker
   - Abrir a página: sempre busca a versão nova no site (com internet);
     sem internet, abre a última que funcionou.
   - Arquivos do programa (assets/*, com nome único por versão): guarda no aparelho
     para abrir rápido e funcionar sem internet. */
const CACHE = "sistema-os-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Página de status do cliente: sempre direto do site (não mistura com o sistema)
  if (url.pathname.endsWith("/status.html")) return;
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req.url, { cache: "no-store", credentials: "same-origin" })
        .then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(k => k.put("./", c)); } return r; })
        .catch(() => caches.match("./").then(r => r || Response.error()))
    );
    return;
  }
  if (url.pathname.includes("/assets/")) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.ok) { const c = r.clone(); caches.open(CACHE).then(k => k.put(req, c)); }
      return r;
    })));
  }
});
