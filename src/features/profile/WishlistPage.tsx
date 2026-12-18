import { Link } from "react-router-dom";
import { useCatalog } from "../catalog/hooks/useCatalog";
import { ProductGrid } from "../../components/ProductGrid";
import { StateView } from "../../components/StateView";
import { useAppState } from "../../app/state";
export default function WishlistPage() {
 const { wishlist } = useAppState(); const catalog = useCatalog({ page: 1, limit: 100 });
 const products = catalog.products.filter((product) => wishlist.includes(product.item_group_id));
 return <div className="stack"><div className="page-title"><small>SAVED FOR LATER</small><h1>Wishlist</h1></div>
 <StateView loading={catalog.loading} error={catalog.error} retry={catalog.reload}/>
 {!catalog.loading && !catalog.error && (products.length ? <ProductGrid products={products}/> : <div className="state"><p>Your wishlist is empty.</p><Link to="/shop">Discover products</Link></div>)}</div>;
}
