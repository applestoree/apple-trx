import { useEffect, useState } from "react";
import { getProductByGroup, listProducts } from "../api/productsApi";
import type { CatalogQuery, Product } from "../types";
export function useCatalog(query: CatalogQuery = {}) {
  const [products, setProducts] = useState<Product[]>([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, limit: 20, total_pages: 1, has_next_page: false });
  const [loading, setLoading] = useState(true); const [error, setError] = useState(""); const [retry, setRetry] = useState(0);
  const key = JSON.stringify(query);
  useEffect(() => {
    const controller = new AbortController(); const params = JSON.parse(key) as CatalogQuery;
    setLoading(true); setError("");
    listProducts(params, controller.signal).then((result) => { setProducts(result.products); setMeta(result.meta); })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Unable to load products."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [key, retry]);
  return { products, meta, loading, error, reload: () => setRetry((value) => value + 1) };
}
export function useProduct(groupId: string) {
  const [product, setProduct] = useState<Product | null>(null); const [loading, setLoading] = useState(true);
  const [error, setError] = useState(""); const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError("");
    getProductByGroup(groupId, controller.signal).then(setProduct)
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Unable to load product."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [groupId, retry]);
  return { product, loading, error, reload: () => setRetry((value) => value + 1) };
}
