// Service worker do Cerquita: recebe notificações push e abre o app no lugar certo.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let dados = {};
  try { dados = event.data ? event.data.json() : {}; } catch { dados = { titulo: "Cerquita", corpo: event.data && event.data.text() }; }
  const titulo = dados.titulo || "Cerquita";
  event.waitUntil(
    self.registration.showNotification(titulo, {
      body: dados.corpo || "",
      icon: "/icone-192.png",
      badge: "/icone-192.png",
      data: { link: dados.link || "/" },
      tag: dados.link || undefined,
      renotify: true,
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destino = new URL((event.notification.data && event.notification.data.link) || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const janelas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const j of janelas) {
      if (j.url.startsWith(self.location.origin)) {
        await j.focus();
        if ("navigate" in j) await j.navigate(destino);
        return;
      }
    }
    await self.clients.openWindow(destino);
  })());
});
