import { createClient } from "@supabase/supabase-js";
export const supabaseUrl = "https://kvqukqlyzhokwmkyntad.supabase.co";
export const supabasePublishedKey = "sb_publishable_814_KiLbAIS9at8ni-fnlg_SdSlrdfd";
export const TRX_PRODUCTS_ENDPOINT = `${supabaseUrl}/functions/v1/trx-products`;
export const supabase = createClient(supabaseUrl, supabasePublishedKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
