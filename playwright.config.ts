import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:3000", trace: "retain-on-failure", ...devices["Desktop Chrome"] },
  webServer: {
    command: "node .github/scripts/start-checkout-e2e.mjs",
    wait: { stdout: /All isolated checkout services ready/ },
    reuseExistingServer: false,
    timeout: 120000,
  },
});
