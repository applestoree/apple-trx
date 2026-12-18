import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Search, Sparkles } from "lucide-react";
import { useCatalog } from "../hooks/useCatalog";
import { getProductByGroup } from "../api/productsApi";
import { ProductGrid } from "../../../components/ProductGrid";
import { StateView } from "../../../components/StateView";
import { useAppState } from "../../../app/state";
import type { Product } from "../types";

const categories = [
  { label: "iPhone", value: "iphone" },
  { label: "Mac", value: "mac" },
  { label: "iPad", value: "ipad" },
  { label: "Watch", value: "applewatch" },
  { label: "Audio", value: "music" },
];

export default function HomePage() {
  const catalog = useCatalog({ page: 1, limit: 24, sort: "newest" });
  const { recentlyViewed } = useAppState();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [recentProducts, setRecentProducts] = useState<Product[]>([]);
  const featured = catalog.products.slice(0, 6);
  const specialPrices = useMemo(
    () => catalog.products.filter((product) => product.variants.some(
      (variant) => variant.sale_price !== null && variant.price !== null && variant.sale_price < variant.price,
    )),
    [catalog.products],
  );

  useEffect(() => {
    let active = true;
    if (!recentlyViewed.length) {
      setRecentProducts([]);
      return () => { active = false; };
    }
    Promise.all(recentlyViewed.slice(0, 6).map((id) => getProductByGroup(id).catch(() => null)))
      .then((items) => {
        if (active) setRecentProducts(items.filter((item): item is Product => item !== null));
      });
    return () => { active = false; };
  }, [recentlyViewed]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = search.trim();
    navigate(query ? "/shop?search=" + encodeURIComponent(query) : "/shop");
  }

  return <div className="stack">
    <section className="hero">
      <small><Sparkles size={13}/> THE TRX EXPERIENCE</small>
      <h1>Make room for<br/><em>what’s next.</em></h1>
      <p>Discover Apple products at The Exchange TRX.</p>
      <form className="hero-search" onSubmit={submitSearch}>
        <Search size={17}/>
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search Apple products" aria-label="Search Apple products"/>
        <button type="submit" aria-label="Search">Go</button>
      </form>
      <div className="orb" aria-hidden="true"></div>
    </section>

    <section>
      <div className="section-title"><div><small>EXPLORE</small><h2>Shop by category</h2></div></div>
      <div className="category-list">{categories.map((category) =>
        <Link key={category.value} to={"/shop?category=" + category.value}>{category.label}<ArrowRight size={13}/></Link>
      )}</div>
    </section>

    <section>
      <div className="section-title"><div><small>CURATED FOR YOU</small><h2>Featured products</h2></div><Link to="/shop">View all <ArrowRight size={14}/></Link></div>
      <StateView loading={catalog.loading} error={catalog.error} empty={catalog.products.length === 0 ? "No products are available yet." : undefined} retry={catalog.reload}/>
      {!catalog.loading && !catalog.error && <ProductGrid products={featured}/>}
    </section>

    {!catalog.loading && !catalog.error && specialPrices.length > 0 && <section>
      <div className="section-title"><div><small>STORE OFFERS</small><h2>Special prices</h2></div><Link to="/shop">Explore <ArrowRight size={14}/></Link></div>
      <ProductGrid products={specialPrices.slice(0, 4)}/>
    </section>}

    {recentProducts.length > 0 && <section>
      <div className="section-title"><div><small>YOUR HISTORY</small><h2>Recently viewed</h2></div></div>
      <ProductGrid products={recentProducts}/>
    </section>}

    <section className="store">
      <small>VISIT US</small>
      <h2>Apple products at<br/>The Exchange TRX.</h2>
      <p>Level 1.40 · The Exchange TRX · Kuala Lumpur</p>
    </section>
  </div>;
}
