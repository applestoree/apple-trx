import { Heart, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { useAppState } from "../app/state";
import type { Product } from "../features/catalog/types";
const money = (value: number) => new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" }).format(value);
export function ProductCard({ product }: { product: Product }) {
  const { addToCart, wishlist, toggleWishlist } = useAppState();
  const variant = product.variants[0];
  const stock = variant.quantity_to_sell_on_facebook;
  const canAdd = stock !== null && stock > 0;
  return <article className="product-card">
    <div className="product-img">
      <Link to={"/product/" + encodeURIComponent(product.item_group_id)}>
        {variant.image_link ? <img src={variant.image_link} alt={product.title} loading="lazy"/> : <span>TRX</span>}
      </Link>
      <button className={"heart " + (wishlist.includes(product.item_group_id) ? "saved" : "")} aria-label="Toggle wishlist" onClick={() => toggleWishlist(product.item_group_id)}><Heart size={17}/></button>
    </div>
    <div className="product-info">
      <small>{product.brand}</small>
      <Link to={"/product/" + encodeURIComponent(product.item_group_id)}>{product.title}</Link>
      <div><b>{money(variant.sale_price ?? variant.price ?? 0)}</b>
        <button className="add" aria-label="Add to bag" disabled={!canAdd} title={canAdd ? "Add to bag" : "Stock availability is not confirmed"} onClick={() => addToCart(variant, product.item_group_id, product.title)}><Plus size={17}/></button>
      </div>
      <small className="stock-note">{stock === null ? "Availability pending" : stock < 1 ? "Out of stock" : stock + " available"}</small>
    </div>
  </article>;
}
