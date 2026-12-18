import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { getRateLimitRejection } from "./rateLimit.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "apikey, authorization, content-type, x-client-info, x-guest-session-id",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
};

const json = (data: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...extraHeaders },
  });

const success = (data: unknown, meta: Record<string, unknown> = {}) =>
  ({ success: true, data, meta, error: null });

const failure = (code: string, message: string) =>
  ({ success: false, data: null, meta: {}, error: { code, message } });

type AdminClient = {
  rpc: (functionName: string, args?: Record<string, unknown>) => Promise<{ data: any; error: any }>;
  from: (table: string) => any;
};
type HandlerDependencies = {
  getAdminClient?: () => unknown;
  getServerSecret?: () => string;
};

function getAdminClient(): AdminClient {
  const url = Deno.env.get("SUPABASE_URL");
  let key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  try {
    const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    key = secretKeys.default ?? key;
  } catch {
    // Keep the dedicated service-role environment variable fallback.
  }
  if (!url || !key) throw new Error("Server database credentials are not configured.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) as unknown as AdminClient;
}

function text(value: unknown, max: number) {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= max
    ? value.trim()
    : null;
}

function isUuid(value: string | null): value is string {
  return value !== null && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function getServerSecret() {
  let secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  try {
    const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    secret = secretKeys.default ?? secret;
  } catch {
    // Use the service-role environment variable fallback.
  }
  return secret;
}

async function hmacFingerprint(secret: string, value: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function mapOrderError(message: string) {
  if (message.includes("PRODUCT_NOT_FOUND")) return { status: 404, code: "PRODUCT_NOT_FOUND", message: "A selected product variant is no longer available." };
  if (message.includes("IDEMPOTENCY_KEY_CONFLICT")) return { status: 409, code: "IDEMPOTENCY_KEY_CONFLICT", message: "This checkout request key has already been used by another guest session." };
  if (message.includes("INVALID_PRODUCT_PRICE")) return { status: 400, code: "INVALID_PRODUCT_PRICE", message: "A selected product has an invalid price. Please contact the store." };
  if (message.includes("INVALID_")) return { status: 400, code: "INVALID_ORDER", message: "The order details are invalid. Review the checkout form and try again." };
  return { status: 500, code: "ORDER_CREATE_FAILED", message: "The order could not be created. Please try again." };
}

async function getOrders(req: Request, getAdmin: () => AdminClient) {
  const url = new URL(req.url);
  const guestSessionId = text(req.headers.get("x-guest-session-id"), 128);
  const orderNumber = text(url.searchParams.get("order_number"), 64);

  if (!isUuid(guestSessionId)) {
    return json(failure("INVALID_GUEST_SESSION", "A valid guest session is required to access orders."), 400);
  }

  const db = getAdmin();
  if (orderNumber) {
    const { data, error } = await db
      .from("trx_orders")
      .select("id,order_number,guest_session_id,customer_name,customer_email,customer_phone,shipping_address,items,subtotal_myr,discount_myr,shipping_fee_myr,total_myr,currency,status,payment_status,shipping_status,payment_method,shipping_method,pickup_location,notes,created_at,updated_at")
      .eq("guest_session_id", guestSessionId)
      .eq("order_number", orderNumber)
      .maybeSingle();

    if (error) {
      console.error("trx-orders detail lookup failed:", error.message);
      return json(failure("ORDER_LOOKUP_FAILED", "Order details could not be loaded."), 500);
    }
    if (!data) return json(failure("ORDER_NOT_FOUND", "No order was found for this guest session."), 404);
    return json(success(data));
  }

  const { data, error } = await db
    .from("trx_orders")
    .select("id,order_number,items,total_myr,currency,status,payment_status,shipping_status,payment_method,shipping_method,pickup_location,created_at")
    .eq("guest_session_id", guestSessionId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    console.error("trx-orders list lookup failed:", error.message);
    return json(failure("ORDER_LOOKUP_FAILED", "Your orders could not be loaded."), 500);
  }
  return json(success(data ?? [], { returned: data?.length ?? 0, limit: 20 }));
}

async function createOrder(req: Request, getAdmin: () => AdminClient, getSecret: () => string) {
  const body = await req.json();
  const guestSessionId = text(body.guest_session_id, 128);
  const idempotencyKey = text(body.idempotency_key, 64);
  const customerName = text(body.customer_name, 160);
  const customerPhone = text(body.customer_phone, 40);
  const customerEmail = body.customer_email == null || body.customer_email === "" ? null : text(body.customer_email, 254);
  const shippingAddress = body.shipping_address;
  const paymentMethod = body.payment_method == null || body.payment_method === ""
    ? "cash"
    : text(body.payment_method, 32);
  const shippingMethod = body.shipping_method == null || body.shipping_method === ""
    ? "pickup"
    : text(body.shipping_method, 32);
  const requestedItems = body.items;

  if (!paymentMethod || !["cash", "bank_transfer", "duitnow_qr"].includes(paymentMethod)) {
    return json(failure("INVALID_PAYMENT_METHOD", "Payment method must be cash, bank_transfer, or duitnow_qr."), 400);
  }
  if (shippingMethod !== "pickup") {
    return json(failure("INVALID_SHIPPING_METHOD", "Only pickup shipping is currently supported."), 400);
  }

  if (!isUuid(guestSessionId) || !isUuid(idempotencyKey) || !customerName || !customerPhone ||
      (body.customer_email != null && body.customer_email !== "" && !customerEmail) ||
      (customerEmail !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(customerEmail)) ||
      !shippingAddress || typeof shippingAddress !== "object" || Array.isArray(shippingAddress) ||
      !Array.isArray(requestedItems) || requestedItems.length < 1 || requestedItems.length > 100) {
    return json(failure("INVALID_PAYLOAD", "A valid guest session, idempotency key, customer, optional email, address, and 1–100 order items are required."), 400);
  }

  const requested = requestedItems.map((item: Record<string, unknown>) => ({
    item_group_id: text(item?.item_group_id, 128),
    variant_id: text(item?.variant_id, 128),
    quantity: Number(item?.quantity),
  }));

  if (requested.some((item) => !item.item_group_id || !item.variant_id ||
      !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 9900)) {
    return json(failure("INVALID_ITEMS", "Each item requires a valid product group, variant, and quantity between 1 and 9,900."), 400);
  }

  const clientIp = text(req.headers.get("cf-connecting-ip"), 64);
  const serverSecret = getSecret();
  if (!clientIp || !serverSecret) {
    return json(failure("RATE_LIMIT_UNAVAILABLE", "Order protection is temporarily unavailable. Please try again later."), 503);
  }

  const [ipFingerprint, sessionFingerprint] = await Promise.all([
    hmacFingerprint(serverSecret, "ip:" + clientIp),
    hmacFingerprint(serverSecret, "session:" + guestSessionId),
  ]);

  const db = getAdmin();
  const { data: rateLimit, error: rateLimitError } = await db.rpc("trx_consume_order_rate_limit", {
    p_ip_fingerprint: ipFingerprint,
    p_session_fingerprint: sessionFingerprint,
  });
  const rateLimitRejection = getRateLimitRejection(rateLimit, Boolean(rateLimitError));
  if (rateLimitRejection) {
    if (rateLimitRejection.status === 503) {
      console.error("trx-orders rate limit failed:", rateLimitError?.message ?? "invalid rate limit response");
    }
    return json(failure(rateLimitRejection.code, rateLimitRejection.message), rateLimitRejection.status,
      rateLimitRejection.retryAfter ? { "Retry-After": rateLimitRejection.retryAfter } : {});
  }

  const { data, error } = await db.rpc("trx_create_order", {
    p_order: {
      guest_session_id: guestSessionId,
      customer_name: customerName,
      customer_email: customerEmail,
      customer_phone: customerPhone,
      shipping_address: shippingAddress,
      payment_method: paymentMethod,
      shipping_method: shippingMethod,
    },
    p_items: requested,
    p_idempotency_key: idempotencyKey,
  });

  if (error || !data) {
    const mapped = mapOrderError(error?.message ?? "unknown");
    console.error("trx-orders atomic create failed:", error?.message ?? "empty response");
    return json(failure(mapped.code, mapped.message), mapped.status);
  }

  return json(success(data), 201);
}

export function createTrxOrdersHandler(dependencies: HandlerDependencies = {}) {
  const getAdmin = (dependencies.getAdminClient ?? getAdminClient) as () => AdminClient;
  const getSecret = dependencies.getServerSecret ?? getServerSecret;

  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });

    try {
      if (req.method === "GET") return await getOrders(req, getAdmin);
      if (req.method === "POST") return await createOrder(req, getAdmin, getSecret);
      return json(failure("METHOD_NOT_ALLOWED", "Only GET, POST, and OPTIONS are supported."), 405);
    } catch (error) {
      console.error("trx-orders request failed:", error instanceof Error ? error.message : "unknown error");
      return json(failure("INVALID_REQUEST", "The request could not be processed."), 400);
    }
  };
}
