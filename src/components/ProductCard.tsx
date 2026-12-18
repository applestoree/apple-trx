import { Heart } from "lucide-react";
import { Link } from "react-router-dom";
import { useAppState } from "../app/state";
import { SquareImg } from "./SquareImg";
import type { Product } from "../features/catalog/types";

const money = (value: number) => new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" }).format(value);

export function ProductCard({ product }: { product: Product }) {
  const { wishlist, toggleWishlist } = useAppState();
  const variant = product.variants[0];
  const price = variant.price;
  const salePrice = variant.sale_price;
  const hasSale = salePrice !== null && (price === null || salePrice !== price);

  return <article className="product-card">
    <div className="product-img">
      <Link to={"/product/" + encodeURIComponent(product.item_group_id)}>
        <SquareImg src={variant.image_link} alt={product.title} loading="lazy" />
      </Link>
      <button className={"heart " + (wishlist.includes(product.item_group_id) ? "saved" : "")} aria-label="Toggle wishlist" onClick={() => toggleWishlist(product.item_group_id)}><Heart size={17}/></button>
    </div>
    <div className="product-info">
      <Link to={"/product/" + encodeURIComponent(product.item_group_id)}>{product.title}</Link>
      <div className="product-prices">
        <b>{money(salePrice ?? price ?? 0)}</b>
        {hasSale && price !== null && <s>{money(price)}</s>}
      </div>
    </div>
  </article>;
}
