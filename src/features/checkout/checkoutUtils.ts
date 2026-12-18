export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function browserStorages(): StorageLike[] {
  const stores: StorageLike[] = [];
  try {
    if (typeof window !== "undefined") stores.push(window.localStorage);
  } catch {
    // Access can throw when browser storage is disabled.
  }
  try {
    if (typeof window !== "undefined") stores.push(window.sessionStorage);
  } catch {
    // Continue with any other available storage.
  }
  return stores;
}

function storageKey(sessionId: string) {
  return "trx_apps_checkout_idempotency_v1_" + sessionId;
}

export function isValidOptionalEmail(value: string): boolean {
  const email = value.trim();
  return email === "" || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function parseRetryAfter(value: string | null, now = Date.now()): number | null {
  if (!value) return null;
  const seconds = Number(value.trim());
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const date = Date.parse(value);
  if (!Number.isFinite(date)) return null;
  return Math.max(0, Math.ceil((date - now) / 1000));
}

export function getOrCreateCheckoutKey(
  sessionId: string,
  stores: StorageLike[] = browserStorages(),
): { key: string | null; persisted: boolean } {
  const keyName = storageKey(sessionId);
  for (const store of stores) {
    try {
      const existing = store.getItem(keyName);
      if (existing && UUID_PATTERN.test(existing)) return { key: existing, persisted: true };
    } catch {
      // Try the next storage implementation.
    }
  }

  const key = crypto.randomUUID();
  for (const store of stores) {
    try {
      store.setItem(keyName, key);
      if (store.getItem(keyName) === key) return { key, persisted: true };
    } catch {
      // Try the next storage implementation.
    }
  }
  return { key: null, persisted: false };
}

export function clearCheckoutKey(sessionId: string, stores: StorageLike[] = browserStorages()) {
  const keyName = storageKey(sessionId);
  for (const store of stores) {
    try {
      store.removeItem(keyName);
    } catch {
      // Clearing one storage must not prevent clearing another.
    }
  }
}
