import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { createTrxOrdersHandler } from "./handler.ts";

const guestSessionId = "11111111-1111-4111-8111-111111111111";
const otherGuestSessionId = "22222222-2222-4222-8222-222222222222";
const idempotencyKey = "33333333-3333-4333-8333-333333333333";
const order = {
  id: "44444444-4444-4444-8444-444444444444",
  order_number: "TRX-20261218-TEST000001",
  guest_session_id: guestSessionId,
  items: [{ item_group_id: "group-1", variant_id: "variant-1", quantity: 1, unit_price_myr: 100, line_total_myr: 100 }],
  total_myr: 100,
  currency: "MYR",
  status: "pending",
  payment_status: "pending",
  shipping_status: "pending",
  payment_method: "cash",
  shipping_method: "pickup",
  pickup_location: "L1.40, The Exchange TRX",
  created_at: "2026-12-18T00:00:00.000Z",
};

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function createMockClient(rateLimit: unknown = { allowed: true }) {
  const filters: Record<string, string> = {};
  const client = {
    rpc: async (name: string) => {
      if (name === "trx_consume_order_rate_limit") return { data: rateLimit, error: null };
      if (name === "trx_create_order") return { data: order, error: null };
      return { data: null, error: { message: "Unexpected RPC" } };
    },
    from: (_table: string) => {
      const query = {
        select(_columns: string) { return query; },
        eq(column: string, value: string) { filters[column] = value; return query; },
        order(_column: string, _options: unknown) { return query; },
        limit(_count: number) {
          return Promise.resolve({ data: filters.guest_session_id === guestSessionId ? [order] : [], error: null });
        },
        maybeSingle() {
          const matches = filters.guest_session_id === guestSessionId && filters.order_number === order.order_number;
          return Promise.resolve({ data: matches ? order : null, error: null });
        },
      };
      return query;
    },
  };
  return client as unknown as ReturnType<typeof createClient>;
}

async function withHttpServer(
  handler: (request: Request) => Response | Promise<Response>,
  run: (baseUrl: string) => Promise<void>,
) {
  const server = Deno.serve({ hostname: "127.0.0.1", port: 0 }, handler);
  const address = server.addr as Deno.NetAddr;
  try {
    await run("http://127.0.0.1:" + address.port);
  } finally {
    await server.shutdown();
  }
}

function validPayload() {
  return {
    guest_session_id: guestSessionId,
    idempotency_key: idempotencyKey,
    customer_name: "Test Customer",
    customer_phone: "+60123456789",
    customer_email: "test@example.com",
    shipping_address: { address: "L1.40, The Exchange TRX", city: "Kuala Lumpur", country: "Malaysia" },
    payment_method: "cash",
    shipping_method: "pickup",
    items: [{ item_group_id: "group-1", variant_id: "variant-1", quantity: 1 }],
  };
}

Deno.test("isolated HTTP checkout creates an order and retrieves it for its guest session", async () => {
  const handler = createTrxOrdersHandler({
    getAdminClient: () => createMockClient(),
    getServerSecret: () => "isolated-test-secret",
  });
  await withHttpServer(handler, async (baseUrl) => {
    const createResponse = await fetch(baseUrl + "/functions/v1/trx-orders", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "127.0.0.1" },
      body: JSON.stringify(validPayload()),
    });
    const created = await createResponse.json();
    assert(createResponse.status === 201, "expected HTTP 201 from isolated checkout");
    assert(created.success === true, "expected success envelope");
    assert(created.data.order_number === order.order_number, "expected returned order number");

    const detailResponse = await fetch(baseUrl + "/functions/v1/trx-orders?order_number=" + order.order_number, {
      headers: { "x-guest-session-id": guestSessionId },
    });
    const detail = await detailResponse.json();
    assert(detailResponse.status === 200, "expected HTTP 200 for guest order retrieval");
    assert(detail.data.order_number === order.order_number, "expected matching order detail");

    const otherSessionResponse = await fetch(baseUrl + "/functions/v1/trx-orders?order_number=" + order.order_number, {
      headers: { "x-guest-session-id": otherGuestSessionId },
    });
    assert(otherSessionResponse.status === 404, "a different guest session must not retrieve the order");
  });
});

Deno.test("isolated HTTP checkout rejects malformed optional email", async () => {
  const handler = createTrxOrdersHandler({
    getAdminClient: () => createMockClient(),
    getServerSecret: () => "isolated-test-secret",
  });
  await withHttpServer(handler, async (baseUrl) => {
    const payload = validPayload();
    payload.customer_email = "not-an-email";
    const response = await fetch(baseUrl + "/functions/v1/trx-orders", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "127.0.0.1" },
      body: JSON.stringify(payload),
    });
    const body = await response.json();
    assert(response.status === 400, "malformed email should be rejected");
    assert(body.error.code === "INVALID_PAYLOAD", "expected invalid payload code");
  });
});

Deno.test("isolated HTTP checkout returns Retry-After on rate limiting", async () => {
  const handler = createTrxOrdersHandler({
    getAdminClient: () => createMockClient({ allowed: false, retry_after_seconds: 23 }),
    getServerSecret: () => "isolated-test-secret",
  });
  await withHttpServer(handler, async (baseUrl) => {
    const response = await fetch(baseUrl + "/functions/v1/trx-orders", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "127.0.0.1" },
      body: JSON.stringify(validPayload()),
    });
    const body = await response.json();
    assert(response.status === 429, "expected HTTP 429");
    assert(response.headers.get("Retry-After") === "23", "expected Retry-After header");
    assert(body.error.code === "RATE_LIMITED", "expected rate-limit error code");
  });
});
