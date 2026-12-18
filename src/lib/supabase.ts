import { createClient } from "@supabase/supabase-js";

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || "https://kvqukqlyzhokwmkyntad.supabase.co";
export const supabasePublishedKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_814_KiLbAIS9at8ni-fnlg_SdSlrdfd";
export const TRX_PRODUCTS_ENDPOINT = `${supabaseUrl}/functions/v1/trx-products`;
export const supabase = createClient(supabaseUrl, supabasePublishedKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
