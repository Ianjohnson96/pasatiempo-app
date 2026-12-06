/**
 * Is this a real browser push subscription? The server later POSTs to the
 * endpoint (with our VAPID token), so an arbitrary URL would let anyone
 * signed in make the server call any host. Only the browser push services.
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge on Android, Samsung, Opera
  /^(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com$/, // Firefox
  /^(?:[a-z0-9-]+\.)*push\.apple\.com$/, // Safari, iOS home-screen apps
  /^(?:[a-z0-9-]+\.)*notify\.windows\.com$/, // Edge on Windows
];

const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;

export function isPushSubscription(keys: { endpoint?: unknown; p256dh?: unknown; auth?: unknown } | null | undefined): boolean {
  if (!keys || typeof keys.endpoint !== "string" || typeof keys.p256dh !== "string" || typeof keys.auth !== "string") return false;
  if (keys.endpoint.length > 1000 || keys.p256dh.length > 200 || keys.auth.length > 100) return false;
  if (!B64URL.test(keys.p256dh) || !B64URL.test(keys.auth)) return false;
  let url: URL;
  try {
    url = new URL(keys.endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
  return PUSH_HOSTS.some((h) => h.test(url.hostname));
}
