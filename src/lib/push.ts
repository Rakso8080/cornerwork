// The VAPID public key is safe to ship. The matching private key lives only
// in the Supabase Edge Function secrets.
const VAPID_PUBLIC_KEY =
  'BLXHTCnNRjPplAXCjXQwUgssNnoKmbfbtku869RUKAL19nEn_9D66OnRLubKGHt9F-qnK0Oh_uBjjEAuBAlq3p0';

export const pushConfigured = Boolean(VAPID_PUBLIC_KEY);

export function pushSupported() {
  return (
    typeof window !== 'undefined' &&
    typeof Notification !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

function urlBase64ToUint8Array(value: string) {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

export interface SerializedPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export async function getOrCreatePushSubscription(): Promise<SerializedPushSubscription | null> {
  if (!pushConfigured || !pushSupported()) return null;
  const registration = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 20000)),
  ]);
  if (!registration) return null;

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    });
  }
  const serialized = subscription.toJSON();
  if (!serialized.endpoint || !serialized.keys?.p256dh || !serialized.keys?.auth) return null;
  return {
    endpoint: serialized.endpoint,
    p256dh: serialized.keys.p256dh,
    auth: serialized.keys.auth,
  };
}
