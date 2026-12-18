import { useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { useProduct } from "../hooks/useCatalog";
import { StateView } from "../../../components/StateView";
import { useAppState } from "../../../app/state";
import type { ProductVariant } from "../types";
const money = (value: number) => new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" }).format(value);

export default function ProductDetailPage() {
  const { item_group_id = "" } = useParams();
  const navigate = useNavigate();
  const query = useProduct(item_group_id);
  const { addToCart, addRecentlyViewed, toggleWishlist, wishlist } = useAppState();
  const [selected, setSelected] = useState<ProductVariant | null>(null);
  const product = query.product;

  useEffect(() => {
    if (product) addRecentlyViewed(product.item_group_id);
  }, [product, addRecentlyViewed]);

  if (query.loading || query.error || !product) {
    return <><Link className="back" to="/shop">← Back to shop</Link><StateView loading={query.loading} error={query.error || (!product && !query.loading ? "Product not found." : undefined)} retry={query.reload}/></>;
  }

  const variant = selected ?? product.variants[0];
  const stock = variant.quantity_to_sell_on_facebook;
  const canAdd = stock !== null && stock > 0;

  return <div className="stack">
    <Link className="back" to="/shop">← Back to shop</Link>
    <div className="detail-img">{variant.image_link ? <img src={variant.image_link} alt={product.title}/> : <span>TRX</span>}</div>
    <div>
      <small>{product.brand} · {product.product_type}</small>
      <h1 className="detail-title">{product.title}</h1>
      <b className="price">{money(variant.sale_price ?? variant.price ?? 0)}</b>
      <p className="description">{product.description || "Explore the details and choose your preferred configuration."}</p>
      <p className="stock-note">{stock === null ? "Availability is not confirmed by the store yet." : stock < 1 ? "Currently out of stock." : stock + " units available."}</p>
    </div>
    {product.variants.length > 1 && <section className="variant">
      <h3>Choose configuration</h3>
      {product.variants.map((item) => <button key={item.id} className={variant.id === item.id ? "selected" : ""} onClick={() => setSelected(item)}>
        <span>{[item.color, item.size].filter(Boolean).join(" / ") || item.id}</span>
        <b>{money(item.sale_price ?? item.price ?? 0)}</b>
        <small>{item.quantity_to_sell_on_facebook == null ? "Stock pending" : item.quantity_to_sell_on_facebook + " available"}</small>
      </button>)}
    </section>}
    <button className="btn secondary" onClick={() => toggleWishlist(product.item_group_id)}>
      {wishlist.includes(product.item_group_id) ? "Remove from wishlist" : "Save to wishlist"}
    </button>
    <button className="btn primary wide" disabled={!canAdd} onClick={() => {
      addToCart(variant, product.item_group_id, product.title);
      navigate("/cart");
    }}>{canAdd ? "Add to bag" : "Availability pending"}</button>
  </div>;
}
