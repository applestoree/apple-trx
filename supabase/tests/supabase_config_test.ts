import { resolveSupabasePublicConfig } from "../../src/lib/supabaseConfig.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertThrows(run: () => unknown, message: string): void {
  let thrown = false;
  try {
    run();
  } catch {
    thrown = true;
  }
  assert(thrown, message);
}

function legacyJwt(role: string): string {
  const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }))
    .replace(/=/g, "");
  const payload = btoa(JSON.stringify({ role }))
    .replace(/=/g, "");
  return `${header}.${payload}.signature`;
}

function config(
  url = "https://project-ref.supabase.co",
  key = "sb_publishable_test-key",
) {
  return resolveSupabasePublicConfig({
    VITE_SUPABASE_URL: url,
    VITE_SUPABASE_PUBLISHABLE_KEY: key,
  });
}

Deno.test("accepts HTTPS Supabase project URL and modern publishable key", () => {
  const result = config();
  assert(result.url === "https://project-ref.supabase.co", "origin should be normalized");
  assert(result.publishableKey === "sb_publishable_test-key", "key should be preserved");
});

Deno.test("accepts nested project subdomain under supabase.co", () => {
  assert(
    config("https://region.project-ref.supabase.co").url ===
      "https://region.project-ref.supabase.co",
    "valid Supabase subdomain should be accepted",
  );
});

Deno.test("accepts localhost HTTP development URL", () => {
  assert(
    config("http://localhost:54321").url === "http://localhost:54321",
    "localhost should be accepted",
  );
});

Deno.test("accepts 127.0.0.1 HTTPS development URL", () => {
  assert(
    config("https://127.0.0.1:54321").url === "https://127.0.0.1:54321",
    "loopback IP should be accepted",
  );
});

Deno.test("rejects missing URL or publishable key", () => {
  assertThrows(
    () => resolveSupabasePublicConfig({ VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test" }),
    "missing URL must fail",
  );
  assertThrows(
    () => resolveSupabasePublicConfig({ VITE_SUPABASE_URL: "https://project.supabase.co" }),
    "missing key must fail",
  );
});

Deno.test("rejects malformed and non-HTTPS public URLs", () => {
  assertThrows(() => config("not-a-url"), "malformed URL must fail");
  assertThrows(
    () => config("http://project-ref.supabase.co"),
    "public HTTP URL must fail",
  );
});

Deno.test("rejects arbitrary public hosts and Supabase suffix lookalikes", () => {
  assertThrows(() => config("https://attacker.example"), "arbitrary host must fail");
  assertThrows(
    () => config("https://project.supabase.co.attacker.example"),
    "suffix lookalike must fail",
  );
  assertThrows(() => config("https://supabase.co"), "root domain is not a project host");
});

Deno.test("rejects URL credentials, non-root paths, query strings, and fragments", () => {
  assertThrows(
    () => config("https://user:pass@project-ref.supabase.co"),
    "credentials must fail",
  );
  assertThrows(
    () => config("https://project-ref.supabase.co/custom"),
    "non-root path must fail",
  );
  assertThrows(
    () => config("https://project-ref.supabase.co?redirect=attacker"),
    "query string must fail",
  );
  assertThrows(
    () => config("https://project-ref.supabase.co#fragment"),
    "fragment must fail",
  );
});

Deno.test("rejects arbitrary non-loopback local names", () => {
  assertThrows(
    () => config("http://localhost.attacker.example:54321"),
    "localhost lookalike must fail",
  );
});

Deno.test("accepts legacy anon JWT and rejects legacy service-role JWT", () => {
  assert(
    config("https://project-ref.supabase.co", legacyJwt("anon")).publishableKey ===
      legacyJwt("anon"),
    "legacy anon JWT should be accepted",
  );
  assertThrows(
    () => config("https://project-ref.supabase.co", legacyJwt("service_role")),
    "legacy service role JWT must fail",
  );
});

Deno.test("rejects secret keys, service-role strings, and malformed keys", () => {
  assertThrows(() => config(undefined, "sb_secret_test"), "secret key must fail");
  assertThrows(() => config(undefined, "service_role_key"), "service-role string must fail");
  assertThrows(() => config(undefined, "not-a-publishable-key"), "malformed key must fail");
  assertThrows(() => config(undefined, "sb_publishable_"), "empty publishable suffix must fail");
});
