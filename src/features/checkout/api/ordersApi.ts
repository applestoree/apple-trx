import { supabase, supabasePublishedKey, supabaseUrl } from "../../../lib/supabase";
import type { CartItem } from "../../../app/state";
import { parseRetryAfter } from "../checkoutUtils";

export type PaymentMethod = "cash" | "bank_transfer" | "duitnow_qr";
export type ShippingMethod = "pickup";

export type CreateOrderInput = {
  guest_session_id: string;
  idempotency_key: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  shipping_address: Record<string, string>;
  payment_method: PaymentMethod;
  shipping_method: ShippingMethod;
  items: Array<Pick<CartItem, "item_group_id" | "variant_id" | "quantity">>;
};

export type OrderItem = {
  item_group_id: string;
  variant_id: string;
  title: string;
  brand: string;
  product_type: string;
  color: string | null;
  size: string | null;
  image_link: string | null;
  quantity: number;
  unit_price_myr: number;
  line_total_myr: number;
};

export type Order = {
  id: string;
  order_number: string;
  guest_session_id: string;
  customer_name?: string;
  customer_email?: string | null;
  customer_phone?: string;
  shipping_address?: Record<string, string>;
  items: OrderItem[];
  subtotal_myr?: number;
  discount_myr?: number;
  shipping_fee_myr?: number;
  total_myr: number;
  currency: string;
  status: string;
  payment_status: string;
  shipping_status: string;
  payment_method: PaymentMethod;
  shipping_method: ShippingMethod;
  pickup_location: string;
  created_at: string;
  updated_at?: string;
};

type Envelope<T> = { success: boolean; data: T | null; error: null | { message?: string } };

export async function createOrder(input: CreateOrderInput): Promise<Order> {
  const { data, error } = await supabase.functions.invoke("trx-orders", { body: input });
  if (error) {
    const context = (error as Error & { context?: Response }).context;
    if (context) {
      const responseBody = await context.clone().json().catch(() => null) as Envelope<Order> | null;
      const message = responseBody?.error?.message || error.message || "Unable to submit the order.";
      if (context.status === 429) {
        const retryAfter = parseRetryAfter(context.headers.get("Retry-After"));
        throw new Error(retryAfter === null
          ? message + " Please wait before trying again."
          : message + " Please try again in about " + retryAfter + " seconds.");
      }
      throw new Error(message);
    }
    throw new Error(error.message || "Unable to submit the order.");
  }
  const payload = data as Envelope<Order> | null;
  if (!payload?.success || !payload.data?.order_number) {
    throw new Error(payload?.error?.message || "The order service returned an invalid response.");
  }
  return payload.data;
}

async function readOrders<T>(params: URLSearchParams, guestSessionId: string): Promise<T> {
  const response = await fetch(supabaseUrl + "/functions/v1/trx-orders?" + params.toString(), {
    method: "GET",
    headers: {
      Accept: "application/json",
      apikey: supabasePublishedKey,
      Authorization: "Bearer " + supabasePublishedKey,
      "x-guest-session-id": guestSessionId,
    },
  });
  const payload = await response.json() as Envelope<T>;
  if (!response.ok || !payload.success || payload.data == null) {
    throw new Error(payload.error?.message || "Unable to load orders.");
  }
  return payload.data;
}

export function listOrders(guestSessionId: string) {
  return readOrders<Order[]>(new URLSearchParams(), guestSessionId);
}

export function getOrder(guestSessionId: string, orderNumber: string) {
  return readOrders<Order>(new URLSearchParams({ order_number: orderNumber }), guestSessionId);
}
