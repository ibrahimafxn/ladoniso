importScripts('./ngsw-worker.js');

self.addEventListener('push', (event) => {
  event.waitUntil(updateAppBadgeFromPush(event));
});

self.addEventListener('notificationclick', (event) => {
  event.waitUntil(clearTransientBadgeIfUnsupported());
});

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
