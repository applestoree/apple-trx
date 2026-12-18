import { getRateLimitRejection } from "./rateLimit.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test("missing rate-limit dependency fails closed with 503", () => {
  const result = getRateLimitRejection(null, true);
  assert(result?.status === 503, "expected HTTP 503");
  assert(result.code === "RATE_LIMIT_UNAVAILABLE", "expected unavailable error");
});

Deno.test("rate-limit RPC error fails closed with 503", () => {
  const result = getRateLimitRejection({ allowed: true }, true);
  assert(result?.status === 503, "RPC errors must not allow checkout");
});

Deno.test("malformed rate-limit response fails closed with 503", () => {
  for (const value of [null, undefined, {}, { allowed: "true" }, []]) {
    const result = getRateLimitRejection(value, false);
    assert(result?.status === 503, "malformed result must fail closed");
  }
});

Deno.test("explicit rate-limit denial returns 429 and retry-after", () => {
  const result = getRateLimitRejection({ allowed: false, retry_after_seconds: 37 }, false);
  assert(result?.status === 429, "expected HTTP 429");
  assert(result.retryAfter === "37", "expected retry-after value");
});

Deno.test("explicit allow returns no rejection", () => {
  assert(getRateLimitRejection({ allowed: true }, false) === null, "expected allowed request");
});
