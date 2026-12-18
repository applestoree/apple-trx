import { supabase } from "../../../lib/supabase";
import type { CartItem } from "../../../app/state";
export type CreateOrderInput = { guest_session_id: string; customer_name: string; customer_phone: string; customer_email: string | null; shipping_address: Record<string, string>; items: Array<Pick<CartItem, "item_group_id" | "variant_id" | "quantity">> };
export async function createOrder(input: CreateOrderInput) {
 const { data, error } = await supabase.functions.invoke("trx-orders", { body: input });
 if (error) throw new Error(error.message || "Unable to submit the order.");
 if (!data?.success || !data?.data?.order_number) throw new Error(data?.error?.message || "The order service returned an invalid response.");
 return data.data as { id: string; order_number: string; total_myr: number; status: string };
}
