import { createClient } from "@supabase/supabase-js";
import { resolveSupabasePublicConfig } from "./supabaseConfig";

const { url: supabaseUrl, publishableKey: supabasePublishedKey } =
  resolveSupabasePublicConfig(import.meta.env);

export { supabaseUrl, supabasePublishedKey };
export const TRX_PRODUCTS_ENDPOINT = `${supabaseUrl}/functions/v1/trx-products`;

export const supabase = createClient(supabaseUrl, supabasePublishedKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
