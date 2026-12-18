import { expect, test } from "@playwright/test";

const guestSessionId = "11111111-1111-4111-8111-111111111111";
const productGroupId = "checkout-e2e-group";
const variantId = "checkout-e2e-variant";

test("browser checkout persists a PostgreSQL order and retrieves it through HTTP", async ({ page, request }) => {
  await page.addInitScript(({ guest, group, variant }) => {
    localStorage.setItem("trx_apps_guest_session_v1", JSON.stringify({
      session_id: guest, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }));
    localStorage.setItem("trx_apps_cart_v1", JSON.stringify({
      version: 1, updated_at: new Date().toISOString(),
      items: [{
        item_group_id: group, variant_id: variant, title: "Isolated Checkout E2E Product",
        color: "Midnight", size: null, image_link: null, quantity: 2,
        price_snapshot: 999, added_at: new Date().toISOString(),
      }],
    }));
  }, { guest: guestSessionId, group: productGroupId, variant: variantId });

  const browserRequests: string[] = [];
  page.on("request", (requestEvent) => {
    if (requestEvent.url().includes("/functions/v1/trx-orders")) browserRequests.push(requestEvent.method());
  });

  await page.goto("/checkout");
  await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();
  await page.getByLabel("Full name").fill("Isolated E2E Customer");
  await page.getByLabel("Phone number").fill("+60123456789");
  await page.getByLabel("Email (optional)").fill("e2e@example.test");
  await page.getByRole("button", { name: "Place order" }).click();

  await expect(page).toHaveURL(/\/orders\/TRX-/);
  const orderHeading = page.locator("h1").filter({ hasText: /^TRX-/ });
  await expect(orderHeading).toBeVisible();
  const orderNumber = (await orderHeading.textContent())?.trim();
  expect(orderNumber).toMatch(/^TRX-/);
  await expect(page.getByText("Isolated Checkout E2E Product")).toBeVisible();
  await expect(page.getByText("Isolated E2E Customer")).toBeVisible();
  expect(browserRequests).toContain("POST");
  expect(browserRequests).toContain("GET");

  const persisted = await request.get("http://127.0.0.1:54322/__test/inspect?guest_session_id=" + guestSessionId);
  expect(persisted.ok()).toBeTruthy();
  const rows = await persisted.json();
  expect(rows).toHaveLength(1);
  expect(rows[0].order_number).toBe(orderNumber);
  expect(Number(rows[0].total_myr)).toBe(2000);
  expect(rows[0].payment_method).toBe("cash");
  expect(rows[0].shipping_method).toBe("pickup");
  expect(rows[0].items[0].quantity).toBe(2);
  expect(rows[0].items[0].unit_price_myr).toBe(1000);
});
