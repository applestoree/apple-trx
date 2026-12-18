import { TRX_PRODUCTS_ENDPOINT } from "../../../lib/supabase";
import type { CatalogQuery, Product, ProductVariant } from "../types";
type Envelope<T> = { success: boolean; data: T | null; meta?: Record<string, unknown>; error: null | { code?: string; message?: string } };
function toVariant(value: unknown): ProductVariant {
  const row = value as Record<string, unknown>;
  const numberOrNull = (input: unknown) => input == null || input === "" ? null : Number(input);
  return { id: String(row.id ?? ""), color: row.color == null ? null : String(row.color),
    image_link: typeof row.image_link === "string" ? row.image_link : null,
    additional_image_link: Array.isArray(row.additional_image_link) ? row.additional_image_link.filter((x): x is string => typeof x === "string") : [],
    size: row.size == null ? null : String(row.size), price: numberOrNull(row.price), sale_price: numberOrNull(row.sale_price),
    quantity_to_sell_on_facebook: row.quantity_to_sell_on_facebook == null ? null : Number(row.quantity_to_sell_on_facebook) };
}
function toProduct(value: unknown): Product {
  const row = value as Record<string, unknown>;
  const variants = Array.isArray(row.variants) ? row.variants.map(toVariant) : [];
  const groupId = String(row.id ?? "");
  if (!groupId || !String(row.title ?? "") || variants.length === 0 || variants.some((item) => !item.id))
    throw new Error("The product service returned an invalid product record.");
  return { id: groupId, item_group_id: groupId, title: String(row.title),
    description: typeof row.description === "string" ? row.description : null,
    rich_text_description: typeof row.rich_text_description === "string" ? row.rich_text_description : null,
    brand: String(row.brand ?? "Apple"), product_type: String(row.product_type ?? "Other"),
    availability: typeof row.availability === "string" ? row.availability : null,
    link: typeof row.link === "string" ? row.link : null, variants };
}
async function request<T>(url: URL, signal?: AbortSignal): Promise<Envelope<T>> {
  const response = await fetch(url, { headers: { Accept: "application/json" }, signal });
  if (!response.ok) {
    const message = response.status === 429 ? "Too many requests. Please try again shortly." :
      response.status >= 500 ? "The product service is temporarily unavailable." :
      response.status === 404 ? "The requested product was not found." :
      response.status === 401 || response.status === 403 ? "The product service denied this request." :
      `The product service returned HTTP ${response.status}.`;
    throw new Error(message);
  }
  const payload = await response.json() as Envelope<T>;
  if (payload.success !== true || payload.error || payload.data == null)
    throw new Error(payload.error?.message || "Unable to load products.");
  return payload;
}
export async function listProducts(query: CatalogQuery = {}, signal?: AbortSignal) {
  const url = new URL(TRX_PRODUCTS_ENDPOINT);
  if (query.search) url.searchParams.set("search", query.search);
  if (query.category) url.searchParams.set("type", query.category);
  if (query.brand) url.searchParams.set("brand", query.brand);
  if (query.minPrice !== undefined) url.searchParams.set("min_price", String(query.minPrice));
  if (query.maxPrice !== undefined) url.searchParams.set("max_price", String(query.maxPrice));
  if (query.sort) url.searchParams.set("sort", query.sort);
  url.searchParams.set("page", String(query.page ?? 1)); url.searchParams.set("limit", String(query.limit ?? 20));
  const payload = await request<unknown[]>(url, signal);
  if (!Array.isArray(payload.data)) throw new Error("The product service returned an invalid list.");
  const products = payload.data.map(toProduct); const meta = payload.meta ?? {};
  return { products, meta: { total: Number(meta.total ?? products.length), page: Number(meta.page ?? query.page ?? 1),
    limit: Number(meta.limit ?? query.limit ?? 20), total_pages: Number(meta.total_pages ?? 1), has_next_page: Boolean(meta.has_next_page) } };
}
export async function getProductByGroup(groupId: string, signal?: AbortSignal) {
  const url = new URL(TRX_PRODUCTS_ENDPOINT); url.searchParams.set("item_group_id", groupId);
  const payload = await request<unknown>(url, signal); return toProduct(payload.data);
}
