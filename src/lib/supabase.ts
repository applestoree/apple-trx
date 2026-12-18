import { createClient } from "@supabase/supabase-js";

const configuredUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const configuredPublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

if (!configuredUrl || !configuredPublishableKey) {
  throw new Error(
    "Supabase configuration is missing. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.",
  );
}

let parsedUrl: URL;
try {
  parsedUrl = new URL(configuredUrl);
} catch {
  throw new Error("VITE_SUPABASE_URL must be a valid absolute URL.");
}

const isLocalHost = parsedUrl.hostname === "localhost" || parsedUrl.hostname === "127.0.0.1";
if ((parsedUrl.protocol !== "https:" && !isLocalHost) ||
    parsedUrl.pathname !== "/" || parsedUrl.search || parsedUrl.hash ||
    parsedUrl.username || parsedUrl.password) {
  throw new Error("VITE_SUPABASE_URL must be an HTTPS Supabase project URL (or a local development URL).");
}

function readJwtRole(key: string): string | null {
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

const legacyJwtRole = readJwtRole(configuredPublishableKey);
if (/^sb_secret_/i.test(configuredPublishableKey) ||
    /service_role/i.test(configuredPublishableKey) ||
    legacyJwtRole === "service_role") {
  throw new Error("A Supabase secret or service-role key must never be used in frontend configuration.");
}
if (!configuredPublishableKey.startsWith("sb_publishable_") && legacyJwtRole !== "anon") {
  throw new Error("VITE_SUPABASE_PUBLISHABLE_KEY must be a Supabase publishable key or legacy anon key.");
}

export const supabaseUrl = parsedUrl.origin;
export const supabasePublishedKey = configuredPublishableKey;
export const TRX_PRODUCTS_ENDPOINT = `${supabaseUrl}/functions/v1/trx-products`;

export const supabase = createClient(supabaseUrl, supabasePublishedKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
