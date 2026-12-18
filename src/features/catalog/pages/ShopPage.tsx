import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useCatalog } from "../hooks/useCatalog";
import { ProductGrid } from "../../../components/ProductGrid";
import { StateView } from "../../../components/StateView";
export default function ShopPage() {
 const [params, setParams] = useSearchParams(); const [search, setSearch] = useState(params.get("search") ?? "");
 const [category, setCategory] = useState(params.get("category") ?? ""); const [brand, setBrand] = useState(params.get("brand") ?? "");
 const [sort, setSort] = useState<"title_asc"|"price_asc"|"price_desc"|"newest">((params.get("sort") as "title_asc"|"price_asc"|"price_desc") || "title_asc");
 const [page, setPage] = useState(Number(params.get("page") ?? 1)); const [debounced, setDebounced] = useState(search);
 useEffect(() => { const timer = window.setTimeout(() => setDebounced(search), 300); return () => window.clearTimeout(timer); }, [search]);
 useEffect(() => { const next = new URLSearchParams(); if (debounced) next.set("search", debounced); if (category) next.set("category", category); if (brand) next.set("brand", brand); if (sort !== "title_asc") next.set("sort", sort); if (page > 1) next.set("page", String(page)); setParams(next, { replace: true }); }, [debounced, category, brand, sort, page, setParams]);
 const catalog = useCatalog({ search: debounced || undefined, category: category || undefined, brand: brand || undefined, sort, page, limit: 20 });
 return <div className="stack"><div className="page-title"><small>THE COLLECTION</small><h1>Shop</h1><p>Find the right Apple product for you.</p></div>
 <label className="search"><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search products" aria-label="Search products"/></label>
 <div className="filters"><select value={category} onChange={(event) => { setCategory(event.target.value); setPage(1); }}><option value="">All categories</option><option value="mac">Mac</option><option value="iphone">iPhone</option><option value="ipad">iPad</option><option value="applewatch">Watch</option><option value="music">Audio</option></select>
 <select value={brand} onChange={(event) => { setBrand(event.target.value); setPage(1); }}><option value="">All brands</option><option value="apple">Apple</option></select>
 <select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="title_asc">Name: A–Z</option><option value="newest">Newest</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option></select></div>
 <p className="muted-note">{catalog.meta.total} products</p><StateView loading={catalog.loading} error={catalog.error} empty={catalog.products.length === 0 ? "No products match these filters." : undefined} retry={catalog.reload}/>
 {!catalog.loading && !catalog.error && <ProductGrid products={catalog.products}/>}
 <div className="pagination"><button className="btn secondary" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button><span>Page {catalog.meta.page} of {Math.max(1, catalog.meta.total_pages)}</span><button className="btn secondary" disabled={!catalog.meta.has_next_page} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>;
}
