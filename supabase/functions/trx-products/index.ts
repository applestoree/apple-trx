import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "apikey, authorization, content-type, x-client-info",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
};

const PRODUCT_COLUMNS = [
  "id",
  "item_group_id",
  "title",
  "description",
  "rich_text_description",
  "brand",
  "product_type",
  "google_product_category",
  "availability",
  "condition",
  "size",
  "color",
  "price",
  "sale_price",
  "sale_price_effective_date",
  "link",
  "image_link",
  "additional_image_link",
  "quantity_to_sell_on_facebook",
  "custom_label_0",
  "custom_label_1",
  "custom_label_2",
  "custom_label_3",
  "custom_label_4",
  "gtin",
  "mpn",
  "fb_product_category",
  "created_at",
  "updated_at",
].join(",");
const PRODUCT_SELECT = PRODUCT_COLUMNS;

type JsonObject = Record<string, unknown>;
type ProductRow = {
  id: string;
  item_group_id: string;
  title: string;
  description: string | null;
  rich_text_description: string | null;
  brand: string;
  product_type: string;
  google_product_category: string | null;
  availability: string | null;
  condition: string | null;
  size: string | null;
  color: string | null;
  price: string | null;
  sale_price: string | null;
  sale_price_effective_date: string | null;
  link: string | null;
  image_link: string | null;
  additional_image_link: unknown;
  quantity_to_sell_on_facebook: number | null;
  custom_label_0: string | null;
  custom_label_1: string | null;
  custom_label_2: string | null;
  custom_label_3: string | null;
  custom_label_4: string | null;
  gtin: string | null;
  mpn: string | null;
  fb_product_category: string | null;
  created_at: string;
  updated_at: string;
};

function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=10, s-maxage=30, stale-while-revalidate=60",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

function success(data: unknown, meta: JsonObject = {}) {
  return { success: true, data, meta, error: null };
}

function failure(code: string, message: string) {
  return { success: false, data: null, meta: {}, error: { code, message } };
}

function getAdminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  let secretKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

  try {
    const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    secretKey = secretKeys.default ?? secretKey;
  } catch {
    // Fall back to the legacy service-role key when available.
  }

  if (!url || !secretKey) {
    throw new Error("Server database credentials are not configured.");
  }

  return createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function parsePositiveInt(value: string | null, fallback: number, max: number) {
  if (value === null || value.trim() === "") return fallback;
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) return null;
  return parsed;
}

function parseMoney(value: string | null) {
  if (!value) return null;
  const parsed = Number.parseFloat(value.replace(/[^0-9.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeImages(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.length > 0);
}

function toVariant(row: ProductRow) {
  return {
    id: row.id,
    color: row.color,
    image_link: row.image_link,
    additional_image_link: normalizeImages(row.additional_image_link),
    size: row.size,
    price: parseMoney(row.price),
    sale_price: parseMoney(row.sale_price),
    quantity_to_sell_on_facebook: row.quantity_to_sell_on_facebook === null ? null : Number(row.quantity_to_sell_on_facebook),
  };
}

function toProduct(row: ProductRow, variants: ProductRow[]) {
  return {
    id: row.item_group_id,
    title: row.title,
    description: row.description,
    rich_text_description: row.rich_text_description,
    brand: row.brand,
    product_type: row.product_type,
    google_product_category: row.google_product_category,
    availability: row.availability,
    condition: row.condition,
    link: row.link,
    created_at: row.created_at,
    updated_at: row.updated_at,
    variants: variants.map(toVariant),
  };
}

function groupProducts(rows: ProductRow[]) {
  const groups = new Map<string, ProductRow[]>();

  for (const row of rows) {
    const group = groups.get(row.item_group_id) ?? [];
    group.push(row);
    groups.set(row.item_group_id, group);
  }

  return [...groups.values()].map((variants) => toProduct(variants[0], variants));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "GET") {
    return json(failure("METHOD_NOT_ALLOWED", "Only GET and OPTIONS are supported."), 405, {
      "Allow": "GET, OPTIONS",
    });
  }

  const url = new URL(req.url);
  const action = url.searchParams.get("action");

  if (action === "health") {
    return json(success({ service: "trx-products", status: "ok" }), 200, {
      "Cache-Control": "no-store",
    });
  }

  const id = url.searchParams.get("id")?.trim() ?? "";
  const itemGroupId = url.searchParams.get("item_group_id")?.trim() ?? "";
  const type = url.searchParams.get("type")?.trim() ?? "";
  const brand = url.searchParams.get("brand")?.trim() ?? "";
  const color = url.searchParams.get("color")?.trim() ?? "";
  const size = url.searchParams.get("size")?.trim() ?? "";
  const search = url.searchParams.get("search")?.trim() ?? "";
  const sort = url.searchParams.get("sort")?.trim() || "title_asc";
  const page = parsePositiveInt(url.searchParams.get("page"), 1, 1000000);
  const limit = parsePositiveInt(url.searchParams.get("limit"), 20, 100);
  const legacyOffset = url.searchParams.get("offset");
  const offset = legacyOffset === null ? null : parsePositiveInt(legacyOffset, 1, 1000000);
  const minPriceText = url.searchParams.get("min_price")?.trim() ?? "";
  const maxPriceText = url.searchParams.get("max_price")?.trim() ?? "";
  const minPrice = minPriceText ? Number(minPriceText) : null;
  const maxPrice = maxPriceText ? Number(maxPriceText) : null;

  if (page === null || limit === null) {
    return json(failure("INVALID_PAGINATION", "page and limit must be positive integers within their allowed limits."), 400);
  }
  if (legacyOffset !== null && offset === null) {
    return json(failure("INVALID_OFFSET", "offset must be a positive integer within the allowed limit."), 400);
  }
  if (id.length > 128 || itemGroupId.length > 128 || type.length > 100 || brand.length > 100 || color.length > 100 || size.length > 100 || search.length > 120) {
    return json(failure("INVALID_PARAMETER", "One or more query parameters exceed the allowed length."), 400);
  }
  if ((minPriceText && !Number.isFinite(minPrice)) || (maxPriceText && !Number.isFinite(maxPrice))) {
    return json(failure("INVALID_PRICE", "min_price and max_price must be valid numbers."), 400);
  }
  if (minPrice !== null && minPrice < 0 || maxPrice !== null && maxPrice < 0 || minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    return json(failure("INVALID_PRICE_RANGE", "The supplied price range is invalid."), 400);
  }
  if (!["title_asc", "title_desc", "price_asc", "price_desc", "newest"].includes(sort)) {
    return json(failure("INVALID_SORT", "sort must be title_asc, title_desc, price_asc, price_desc, or newest."), 400);
  }
  if ((id || itemGroupId) && (type || brand || color || size || search || minPriceText || maxPriceText || sort !== "title_asc" || url.searchParams.has("page") || url.searchParams.has("limit") || url.searchParams.has("offset"))) {
    return json(failure("INVALID_PARAMETER_COMBINATION", "Use id or item_group_id by itself to retrieve one product."), 400);
  }

  try {
    const db = getAdminClient();

    if (id || itemGroupId) {
      let query = db.from("trx_products").select(PRODUCT_SELECT);
      if (id) query = query.eq("id", id);
      if (itemGroupId) query = query.eq("item_group_id", itemGroupId);
      const { data: rows, error } = await query;
      if (error) {
        console.error("trx-products detail query failed:", error.message);
        return json(failure("DATABASE_ERROR", "Products could not be retrieved."), 500);
      }
      const detailRows = ((rows ?? []) as unknown as ProductRow[]).filter((row) => {
        const effectivePrice = parseMoney(row.sale_price) ?? parseMoney(row.price);
        return (minPrice === null || (effectivePrice !== null && effectivePrice >= minPrice)) &&
          (maxPrice === null || (effectivePrice !== null && effectivePrice <= maxPrice));
      });
      if (id) {
        const row = detailRows[0];
        if (!row) return json(failure("PRODUCT_NOT_FOUND", "No product was found for the supplied id."), 404);
        return json(success(toProduct(row, [row])));
      }
      if (!detailRows.length) return json(failure("PRODUCT_NOT_FOUND", "No product was found for the supplied item_group_id."), 404);
      return json(success(toProduct(detailRows[0], detailRows)));
    }

    const escapedSearch = search.replace(/[\\%_,().]/g, " ").replace(/\\s+/g, " ").trim();
    const { data: result, error } = await db.rpc("trx_list_products", {
      p_type: type || null,
      p_brand: brand || null,
      p_color: color || null,
      p_size: size || null,
      p_search: escapedSearch || null,
      p_min_price: minPrice,
      p_max_price: maxPrice,
      p_sort: sort,
      p_page: legacyOffset === null ? page : Math.floor(((offset ?? 1) - 1) / limit) + 1,
      p_limit: limit,
    });

    if (error || !result || !Array.isArray(result.products)) {
      console.error("trx-products paginated query failed:", error?.message ?? "invalid RPC response");
      return json(failure("DATABASE_ERROR", "Products could not be retrieved."), 500);
    }

    const effectivePage = legacyOffset === null ? page : Math.floor(((offset ?? 1) - 1) / limit) + 1;
    const total = Number(result.total) || 0;
    const sourceRows = Number(result.source_rows) || 0;
    const returned = result.products.length;
    return json(success(result.products, {
      total,
      page: effectivePage,
      limit,
      total_pages: Math.ceil(total / limit),
      has_next_page: effectivePage * limit < total,
      returned,
      filters: {
        type: type || null,
        brand: brand || null,
        color: color || null,
        size: size || null,
        search: search || null,
        min_price: minPrice,
        max_price: maxPrice,
        sort,
      },
      source_rows: sourceRows,
    }));
  } catch (error) {
    console.error("trx-products request failed:", error instanceof Error ? error.message : "unknown error");
    return json(failure("INTERNAL_ERROR", "The products request could not be completed."), 500);
  }
});
