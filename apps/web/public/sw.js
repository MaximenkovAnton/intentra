self.addEventListener("push", (event) => {
  if (event.data === null || event.data === undefined) return
  const payload = event.data.json()
  const title = payload.title
  const body =
    typeof payload.body === "string" && payload.body.length > 0
      ? payload.body
      : payload.projectName
        ? payload.projectName + " · " + payload.title
        : payload.title
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      data: { kind: payload.kind, url: payload.deepLink },
    }),
  )
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const data = event.notification.data || {}
  const url = typeof data.url === "string" ? data.url : "/notifications"
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      const target = new URL(url, self.location.origin)
      const sameTab = (clientUrl) =>
        clientUrl.origin === target.origin &&
        clientUrl.pathname === target.pathname &&
        clientUrl.search === target.search
      const matching = clientList.find((client) => sameTab(new URL(client.url)))
      if (matching !== undefined) return matching.focus()
      return self.clients.openWindow(url).catch(() => {
        const fallback = clientList.find((client) => {
          const clientUrl = new URL(client.url)
          return clientUrl.origin === target.origin && !sameTab(clientUrl)
        })
        if (fallback === undefined) throw new Error("no_client_to_navigate")
        return fallback.navigate(url)
      })
    }),
  )
})
