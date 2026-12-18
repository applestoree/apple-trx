import {
  clearCheckoutKey,
  getOrCreateCheckoutKey,
  isValidOptionalEmail,
  parseRetryAfter,
  type StorageLike,
} from "../../src/features/checkout/checkoutUtils.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

class MemoryStorage implements StorageLike {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
}

Deno.test("optional email accepts blank and valid addresses only", () => {
  assert(isValidOptionalEmail(""), "blank optional email should be accepted");
  assert(isValidOptionalEmail("  "), "whitespace optional email should be accepted");
  assert(isValidOptionalEmail("trx@example.com"), "valid email should be accepted");
  assert(!isValidOptionalEmail("not-an-email"), "malformed email should be rejected");
  assert(!isValidOptionalEmail("trx@localhost"), "email without a domain suffix should be rejected");
});

Deno.test("Retry-After parses seconds and HTTP dates", () => {
  assert(parseRetryAfter("37") === 37, "seconds value should be parsed");
  assert(parseRetryAfter("0") === 0, "zero seconds should be preserved");
  assert(parseRetryAfter("invalid") === null, "invalid header should return null");
  assert(parseRetryAfter("Thu, 01 Jan 1970 00:00:10 GMT", 0) === 10, "HTTP date should be parsed");
  assert(parseRetryAfter("Thu, 01 Jan 1970 00:00:02 GMT", 5000) === 0, "past date should clamp to zero");
});

Deno.test("checkout idempotency key survives storage-backed reload", () => {
  const storage = new MemoryStorage();
  const first = getOrCreateCheckoutKey("guest-session-123456", [storage]);
  const second = getOrCreateCheckoutKey("guest-session-123456", [storage]);
  assert(first.persisted && first.key, "key should be persisted");
  assert(second.key === first.key, "reload should recover the same key");
});

Deno.test("checkout key falls back to another available storage", () => {
  const unavailable: StorageLike = {
    getItem() { throw new Error("storage unavailable"); },
    setItem() { throw new Error("storage unavailable"); },
    removeItem() { throw new Error("storage unavailable"); },
  };
  const fallback = new MemoryStorage();
  const first = getOrCreateCheckoutKey("guest-session-123456", [unavailable, fallback]);
  const second = getOrCreateCheckoutKey("guest-session-123456", [unavailable, fallback]);
  assert(first.persisted && first.key, "fallback storage should persist the key");
  assert(second.key === first.key, "fallback storage should recover the same key");
});

Deno.test("checkout refuses to provide a new key when all storage is unavailable", () => {
  const unavailable: StorageLike = {
    getItem() { throw new Error("storage unavailable"); },
    setItem() { throw new Error("storage unavailable"); },
    removeItem() { throw new Error("storage unavailable"); },
  };
  const result = getOrCreateCheckoutKey("guest-session-123456", [unavailable]);
  assert(result.key === null && !result.persisted, "unsafe non-persistent key must not be returned");
});

Deno.test("successful checkout clears the key from every available storage", () => {
  const firstStorage = new MemoryStorage();
  const secondStorage = new MemoryStorage();
  const first = getOrCreateCheckoutKey("guest-session-123456", [firstStorage]);
  assert(first.key, "key should exist");
  secondStorage.setItem("trx_apps_checkout_idempotency_v1_guest-session-123456", first.key);
  clearCheckoutKey("guest-session-123456", [firstStorage, secondStorage]);
  assert(firstStorage.getItem("trx_apps_checkout_idempotency_v1_guest-session-123456") === null, "primary key should be cleared");
  assert(secondStorage.getItem("trx_apps_checkout_idempotency_v1_guest-session-123456") === null, "fallback key should be cleared");
});
