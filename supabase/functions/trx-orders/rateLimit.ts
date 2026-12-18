export type RateLimitRejection = {
  status: 429 | 503;
  code: "RATE_LIMITED" | "RATE_LIMIT_UNAVAILABLE";
  message: string;
  retryAfter?: string;
};

/**
 * Returns a rejection for every failed or malformed limiter result.
 * A null result means the database explicitly allowed the request.
 */
export function getRateLimitRejection(
  rateLimit: unknown,
  failed: boolean,
): RateLimitRejection | null {
  if (
    failed ||
    !rateLimit ||
    typeof rateLimit !== "object" ||
    Array.isArray(rateLimit) ||
    typeof (rateLimit as { allowed?: unknown }).allowed !== "boolean"
  ) {
    return {
      status: 503,
      code: "RATE_LIMIT_UNAVAILABLE",
      message: "Order protection is temporarily unavailable. Please try again later.",
    };
  }

  const result = rateLimit as { allowed: boolean; retry_after_seconds?: unknown };
  if (result.allowed) return null;

  const retryAfter = Math.max(1, Number(result.retry_after_seconds) || 600);
  return {
    status: 429,
    code: "RATE_LIMITED",
    message: "Too many order attempts. Please wait before trying again.",
    retryAfter: String(retryAfter),
  };
}
