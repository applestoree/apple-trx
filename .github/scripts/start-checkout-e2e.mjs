import { spawn } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const children = [];
const env = { ...process.env };
function launch(command, args, extraEnv = {}, cwd = process.cwd()) {
  const child = spawn(command, args, {
    cwd,
    env: { ...env, ...extraEnv },
    stdio: "inherit",
  });
  children.push(child);
  child.on("exit", (code, signal) => {
    if (code !== 0 && code !== null) {
      console.error("Checkout E2E service exited:", command, code, signal || "");
    }
  });
  return child;
}

launch("node", [".github/scripts/checkout-e2e-postgrest-bridge.mjs"]);
const denoRoot = mkdtempSync(join(tmpdir(), "trx-orders-checkout-e2e-"));
cpSync("supabase/functions/trx-orders", join(denoRoot, "trx-orders"), { recursive: true });
launch("deno", [
  "run", "--allow-net", "--allow-env", "--allow-read",
  join(denoRoot, "trx-orders/index.ts"),
], {
  SUPABASE_URL: "http://127.0.0.1:54322",
  SUPABASE_SERVICE_ROLE_KEY: "local-e2e-service-role-key",
  SUPABASE_SECRET_KEYS: "{\"default\":\"local-e2e-service-role-key\"}",
}, denoRoot);
launch("npm", ["run", "dev", "--", "--host", "127.0.0.1", "--port", "3000"], {
  VITE_SUPABASE_URL: "http://127.0.0.1:54322",
  VITE_SUPABASE_PUBLISHABLE_KEY: "local-e2e-publishable-key",
  VITE_TRX_ORDERS_ATOMIC_ENABLED: "true",
});

async function waitFor(url, expectedStatus, label) {
  const deadline = Date.now() + 90000;
  let lastError = "not ready";
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { method: url.includes(":8000") ? "OPTIONS" : "GET" });
      if (response.status === expectedStatus) {
        console.log("Checkout E2E service ready:", label);
        return;
      }
      lastError = "HTTP " + response.status;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Timed out waiting for " + label + ": " + lastError);
}

try {
  await Promise.all([
    waitFor("http://127.0.0.1:54322/__test/inspect?guest_session_id=11111111-1111-4111-8111-111111111111", 200, "PostgreSQL bridge"),
    waitFor("http://127.0.0.1:8000/", 204, "trx-orders handler"),
    waitFor("http://127.0.0.1:3000/", 200, "Vite checkout app"),
  ]);
  console.log("All isolated checkout services ready");
} catch (error) {
  console.error(error);
  for (const child of children) child.kill("SIGTERM");
  process.exitCode = 1;
}

function shutdown() {
  for (const child of children) child.kill("SIGTERM");
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
process.on("exit", () => rmSync(denoRoot, { recursive: true, force: true }));
