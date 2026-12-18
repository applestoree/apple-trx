export interface SupabasePublicConfig {
  url: string;
  publishableKey: string;
}

export interface SupabaseEnvironment {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}

function readLegacyJwtRole(key: string): string | null {
  const parts = key.split(".");
  if (parts.length !== 3) return null;

  try {
    const payload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const decoded = atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "="));
    const role = JSON.parse(decoded).role;
    return typeof role === "string" ? role : null;
  } catch {
    return null;
  }
}

function validateSupabaseUrl(value: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("VITE_SUPABASE_URL must be a valid absolute URL.");
  }

  const isLocalHost =
    parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  const isSupabaseProjectHost =
    parsed.hostname.endsWith(".supabase.co") &&
    parsed.hostname.length > ".supabase.co".length;

  if (
    (isLocalHost
      ? parsed.protocol !== "http:" && parsed.protocol !== "https:"
      : parsed.protocol !== "https:" || !isSupabaseProjectHost) ||
    parsed.pathname !== "/" ||
    parsed.search ||
    parsed.hash ||
    parsed.username ||
    parsed.password
  ) {
    throw new Error(
      "VITE_SUPABASE_URL must be an HTTPS Supabase project URL or a localhost/127.0.0.1 development URL.",
    );
  }

  return parsed;
}

function validatePublishableKey(value: string): string {
  const legacyJwtRole = readLegacyJwtRole(value);

  if (
    /^sb_secret_/i.test(value) ||
    /service_role/i.test(value) ||
    legacyJwtRole === "service_role"
  ) {
    throw new Error(
      "A Supabase secret or service-role key must never be used in frontend configuration.",
    );
  }

  if (
    !(value.startsWith("sb_publishable_") && value.length > "sb_publishable_".length) &&
    legacyJwtRole !== "anon"
  ) {
    throw new Error(
      "VITE_SUPABASE_PUBLISHABLE_KEY must be a Supabase publishable key or legacy anon key.",
    );
  }

  return value;
}

export function resolveSupabasePublicConfig(
  env: SupabaseEnvironment,
): SupabasePublicConfig {
  const configuredUrl = env.VITE_SUPABASE_URL?.trim();
  const configuredPublishableKey =
    env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

  if (!configuredUrl || !configuredPublishableKey) {
    throw new Error(
      "Supabase configuration is missing. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.",
    );
  }

  const parsedUrl = validateSupabaseUrl(configuredUrl);
  const publishableKey = validatePublishableKey(configuredPublishableKey);

  return {
    url: parsedUrl.origin,
    publishableKey,
  };
}
