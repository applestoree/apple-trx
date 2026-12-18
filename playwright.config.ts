import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:3000", trace: "retain-on-failure", ...devices["Desktop Chrome"] },
  webServer: [
    {
      command: "node .github/scripts/checkout-e2e-postgrest-bridge.mjs",
      url: "http://127.0.0.1:54322/__test/inspect?guest_session_id=11111111-1111-4111-8111-111111111111",
      reuseExistingServer: false, timeout: 30000,
    },
    {
      command: "deno run --node-modules-dir=auto --allow-net --allow-env --allow-read supabase/functions/trx-orders/index.ts",
      wait: { stdout: /Listening on/ },
      reuseExistingServer: false, timeout: 30000,
      env: {
        SUPABASE_URL: "http://127.0.0.1:54322",
        SUPABASE_SERVICE_ROLE_KEY: "local-e2e-service-role-key",
        SUPABASE_SECRET_KEYS: "{\"default\":\"local-e2e-service-role-key\"}",
      },
    },
    {
      command: "npm run dev -- --host 127.0.0.1 --port 3000",
      url: "http://127.0.0.1:3000",
      reuseExistingServer: false, timeout: 30000,
      env: {
        VITE_SUPABASE_URL: "http://127.0.0.1:54322",
        VITE_SUPABASE_PUBLISHABLE_KEY: "local-e2e-publishable-key",
        VITE_TRX_ORDERS_ATOMIC_ENABLED: "true",
      },
    },
  ],
});
