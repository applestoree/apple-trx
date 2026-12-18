export const STORAGE_KEYS = {
  cart: "trx_apps_cart_v1", wishlist: "trx_apps_wishlist_v1",
  recentlyViewed: "trx_apps_recently_viewed_v1", profile: "trx_apps_profile_draft_v1",
  guestSession: "trx_apps_guest_session_v1",
} as const;
export function readStorage<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; }
  catch { return fallback; }
}
export function writeStorage<T>(key: string, value: T): boolean {
  if (typeof window === "undefined") return false;
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
export function createGuestSession() {
  const now = new Date().toISOString();
  return { session_id: crypto.randomUUID(), created_at: now, updated_at: now };
}
