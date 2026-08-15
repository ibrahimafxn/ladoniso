importScripts('./ngsw-worker.js');

self.addEventListener('push', (event) => {
  event.waitUntil(updateAppBadgeFromPush(event));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    Promise.all([clearTransientBadgeIfUnsupported(), openDeepLink(event)]),
  );
});

async function openDeepLink(event) {
  const deepLink = event.notification?.data?.deepLink || '/notifications';
  const targetUrl = new URL(deepLink, self.location.origin).href;

  const windowClients = await clients.matchAll({
    type: 'window',
    includeUncontrolled: true,
  });

  for (const client of windowClients) {
    if (new URL(client.url).origin !== self.location.origin) continue;
    if ('focus' in client) {
      await client.focus();
      if ('navigate' in client) {
        try {
          await client.navigate(targetUrl);
        } catch {
          // Certains navigateurs refusent navigate() hors contexte sécurisé
          // précis : le focus reste acquis, tant pis pour la redirection.
        }
      }
      return;
    }
  }

  if (clients.openWindow) {
    await clients.openWindow(targetUrl);
  }
}

async function updateAppBadgeFromPush(event) {
  if (!navigator.setAppBadge) return;

  const payload = readPushPayload(event);
  const rawCount = payload?.notification?.data?.badgeCount ?? payload?.data?.badgeCount;
  const badgeCount = Number(rawCount);

  try {
    if (Number.isFinite(badgeCount) && badgeCount > 0) {
      await navigator.setAppBadge(badgeCount);
    } else if (Number.isFinite(badgeCount) && badgeCount <= 0 && navigator.clearAppBadge) {
      await navigator.clearAppBadge();
    } else {
      await navigator.setAppBadge();
    }
  } catch {
    // Some browsers expose the API but reject it outside installed PWA contexts.
  }
}

async function clearTransientBadgeIfUnsupported() {
  if (!navigator.clearAppBadge) return;
  try {
    await navigator.clearAppBadge();
  } catch {
    // Best effort only.
  }
}

function readPushPayload(event) {
  try {
    return event.data?.json() ?? null;
  } catch {
    return null;
  }
}
