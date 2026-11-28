self.addEventListener("push", (event) => {
  if (!event.data) return;

  let data;
  try {
    data = event.data.json();
  } catch (error) {
    console.error("No se pudo interpretar una notificación push.", error);
    return;
  }

  const title = typeof data.title === "string" ? data.title : "Alerta de inventario";
  const targetUrl = typeof data.url === "string" ? data.url : "/inventario?notifications=1";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === "string" ? data.body : "Revisa las notificaciones pendientes.",
      icon: "/korta-logo.png",
      tag: typeof data.notificationId === "string" ? data.notificationId : undefined,
      data: { targetUrl },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const rawTarget = event.notification.data?.targetUrl;
    const target = new URL(typeof rawTarget === "string" ? rawTarget : "/inventario?notifications=1", self.location.origin);
    const targetUrl = target.origin === self.location.origin
      ? target.href
      : new URL("/inventario?notifications=1", self.location.origin).href;
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });

    for (const client of clients) {
      if ("focus" in client) {
        await client.navigate(targetUrl);
        await client.focus();
        return;
      }
    }

    await self.clients.openWindow(targetUrl);
  })());
});
