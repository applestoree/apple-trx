import http from "node:http";
import { Pool } from "pg";

const pool = new Pool({
  host: process.env.PGHOST || "127.0.0.1",
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE || "trx_test",
  user: process.env.PGUSER || "postgres",
  password: process.env.PGPASSWORD || "postgres",
});
const edgeFunction = process.env.EDGE_FUNCTION_URL || "http://127.0.0.1:8000";
const publishableKey = "local-e2e-publishable-key";

function send(res, status, body, extra = {}) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "apikey, authorization, content-type, x-client-info, x-guest-session-id",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    ...extra,
  });
  res.end(body === null ? "" : JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://127.0.0.1:54322");
    if (req.method === "OPTIONS") return send(res, 204, null);

    if (url.pathname === "/functions/v1/trx-orders") {
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) {
        if (typeof value === "string") headers.set(name, value);
        else if (Array.isArray(value)) headers.set(name, value.join(", "));
      }
      headers.set("cf-connecting-ip", "127.0.0.1");
      headers.set("apikey", publishableKey);
      const upstream = await fetch(edgeFunction + url.pathname + url.search, {
        method: req.method,
        headers,
        body: req.method === "GET" || req.method === "HEAD" ? undefined : await readBody(req),
      });
      res.writeHead(upstream.status, Object.fromEntries(upstream.headers.entries()));
      return res.end(await upstream.text());
    }

    if (url.pathname === "/rest/v1/rpc/trx_consume_order_rate_limit" && req.method === "POST") {
      const input = JSON.parse(await readBody(req));
      const result = await pool.query(
        "select public.trx_consume_order_rate_limit($1, $2) as value",
        [input.p_ip_fingerprint, input.p_session_fingerprint],
      );
      return send(res, 200, result.rows[0].value);
    }

    if (url.pathname === "/rest/v1/rpc/trx_create_order" && req.method === "POST") {
      const input = JSON.parse(await readBody(req));
      const result = await pool.query(
        "select public.trx_create_order($1::jsonb, $2::jsonb, $3::text) as value",
        [JSON.stringify(input.p_order), JSON.stringify(input.p_items), input.p_idempotency_key],
      );
      return send(res, 200, result.rows[0].value);
    }

    if (url.pathname === "/rest/v1/trx_orders" && req.method === "GET") {
      const guest = (url.searchParams.get("guest_session_id") || "").replace(/^eq\./, "");
      const orderNumber = (url.searchParams.get("order_number") || "").replace(/^eq\./, "");
      const result = await pool.query(
        "select id, order_number, guest_session_id, customer_name, customer_email, customer_phone, shipping_address, items, subtotal_myr, discount_myr, shipping_fee_myr, total_myr, currency, status, payment_status, shipping_status, payment_method, shipping_method, pickup_location, notes, created_at, updated_at from public.trx_orders where guest_session_id=$1 and ($2='' or order_number=$2) order by created_at desc limit 20",
        [guest, orderNumber],
      );
      const rows = result.rows;
      const single = (req.headers.accept || "").includes("application/vnd.pgrst.object+json");
      if (single && rows.length !== 1) return send(res, 406, { code: "PGRST116", message: "No single row returned" });
      return send(res, 200, single ? rows[0] : rows, { "content-range": "0-" + Math.max(0, rows.length - 1) + "/*" });
    }

    if (url.pathname === "/__test/inspect") {
      const guest = url.searchParams.get("guest_session_id");
      const result = await pool.query(
        "select order_number, guest_session_id, total_myr::numeric as total_myr, payment_method, shipping_method, items from public.trx_orders where guest_session_id=$1",
        [guest],
      );
      return send(res, 200, result.rows);
    }

    return send(res, 404, { message: "Not found" });
  } catch (error) {
    console.error("checkout E2E bridge error", error);
    return send(res, 500, { message: "Isolated checkout test bridge failed" });
  }
});

server.listen(54322, "127.0.0.1", () => console.log("isolated PostgREST bridge listening on 54322"));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => {
  server.close();
  void pool.end();
});
