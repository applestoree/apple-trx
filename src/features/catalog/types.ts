export type ProductVariant = {
  id: string; color: string | null; image_link: string | null; additional_image_link: string[];
  size: string | null; price: number | null; sale_price: number | null; quantity_to_sell_on_facebook: number | null;
};
export type Product = {
  id: string; item_group_id: string; title: string; description: string | null;
  rich_text_description: string | null; brand: string; product_type: string;
  availability: string | null; link: string | null; variants: ProductVariant[];
};
export type CatalogQuery = {
  search?: string; category?: string; brand?: string; minPrice?: number; maxPrice?: number;
  sort?: "title_asc" | "title_desc" | "price_asc" | "price_desc" | "newest";
  page?: number; limit?: number;
};
