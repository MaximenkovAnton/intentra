const PRECACHE_PREFIX = "intentra-precache-";
const RUNTIME_PREFIX = "intentra-runtime-";
const PRECACHE = /* __PRECACHE__ */ [];
const BUILD_ID = /* __BUILD_ID__ */ "dev";
const PRECACHE_CACHE = PRECACHE_PREFIX + BUILD_ID;
const RUNTIME_CACHE = RUNTIME_PREFIX + BUILD_ID;
const OFFLINE_URL = "/offline.html";

const sameOrigin = (value) => new URL(value, self.location.origin).origin === self.location.origin;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(PRECACHE_CACHE).then((cache) => cache.addAll(PRECACHE)),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.map((name) => {
          const managed = name.startsWith(PRECACHE_PREFIX) || name.startsWith(RUNTIME_PREFIX);
          if (!managed || name === PRECACHE_CACHE || name === RUNTIME_CACHE) return undefined;
          return caches.delete(name);
        }),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === null || typeof event.data !== "object") return;
  if (event.data.type !== "SKIP_WAITING") return;
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(networkFirstDocument(request));
    return;
  }
  event.respondWith(cacheFirst(request));
});

const isDocumentResponse = (response) => {
  const contentType = response.headers.get("content-type") || "";
  return response.ok && contentType.toLowerCase().includes("text/html");
};

const isShellDocument = (request, response) => {
  if (!isDocumentResponse(response)) return false;
  const requestUrl = new URL(request.url);
  if (requestUrl.pathname === OFFLINE_URL) return false;
  if (!sameOrigin(request.url)) return false;
  return response.url === "" ? true : sameOrigin(response.url);
};

const networkFirstDocument = async (request) => {
  try {
    const response = await fetch(request);
    if (isShellDocument(request, response)) {
      const cache = await caches.open(PRECACHE_CACHE);
      await cache.put("/index.html", response.clone());
    }
    return response;
  } catch {
    const cache = await caches.open(PRECACHE_CACHE);
    const shell = await cache.match("/index.html");
    if (shell !== undefined) return shell;
    const offline = await cache.match(OFFLINE_URL);
    if (offline !== undefined) return offline;
    return new Response("", { status: 503, headers: { "content-type": "text/plain" } });
  }
};

const cacheFirst = async (request) => {
  const precache = await caches.open(PRECACHE_CACHE);
  const precached = await precache.match(request);
  if (precached !== undefined) return precached;
  if (new URL(request.url).pathname.startsWith("/assets/")) return runtimeCacheFirst(request);
  return fetch(request);
};

const runtimeCacheFirst = async (request) => {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(request);
  if (cached !== undefined) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
};

const urlBase64ToUint8Array = (value) => {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const normalized = `${value}${padding}`.replace(/-/g, "+").replace(/_/g, "/");
  const decoded = atob(normalized);
  const bytes = new Uint8Array(decoded.length);
  for (let index = 0; index < decoded.length; index += 1) {
    bytes[index] = decoded.charCodeAt(index);
  }
  return bytes;
};

const resubscribe = async () => {
  const channelsResponse = await fetch("/api/channels", {
    credentials: "include",
    headers: { accept: "application/json" },
  });
  if (!channelsResponse.ok) return;
  const channels = await channelsResponse.json();
  const publicKey = channels && channels.push ? channels.push.publicKey : undefined;
  if (typeof publicKey !== "string" || publicKey.length === 0) return;
  const subscription = await self.registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey),
  });
  const json = subscription.toJSON();
  if (
    json.endpoint === undefined ||
    json.keys === undefined ||
    json.keys.p256dh === undefined ||
    json.keys.auth === undefined
  ) {
    return;
  }
  await fetch("/api/channels/push/subscriptions", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
    }),
  });
};

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(resubscribe().catch(() => undefined));
});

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
      tag: payload.tag || "digest",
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
