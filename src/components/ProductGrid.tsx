import type { Product } from "../features/catalog/types";
import { ProductCard } from "./ProductCard";
export function ProductGrid({ products }: { products: Product[] }) { return <div className="grid">{products.map((product) => <ProductCard key={product.item_group_id} product={product}/>)}</div>; }
