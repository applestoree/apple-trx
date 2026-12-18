import { Link } from "react-router-dom";
import { ArrowRight, Sparkles } from "lucide-react";
import { useCatalog } from "../hooks/useCatalog";
import { ProductGrid } from "../../../components/ProductGrid";
import { StateView } from "../../../components/StateView";
import { useAppState } from "../../../app/state";
export default function HomePage() {
 const catalog = useCatalog({ page: 1, limit: 12, sort: "newest" }); const { recentlyViewed } = useAppState();
 return <div className="stack"><section className="hero"><small><Sparkles size={13}/> THE TRX EXPERIENCE</small><h1>Make room for<br/><em>what’s next.</em></h1><p>Discover Apple products at The Exchange TRX.</p><Link className="btn light" to="/shop">Explore collection <ArrowRight size={15}/></Link><div className="orb"></div></section>
 <section><div className="section-title"><div><small>CURATED FOR YOU</small><h2>Featured products</h2></div><Link to="/shop">View all <ArrowRight size={14}/></Link></div>
 <StateView loading={catalog.loading} error={catalog.error} empty={catalog.products.length === 0 ? "No products are available yet." : undefined} retry={catalog.reload}/>{!catalog.loading && !catalog.error && <ProductGrid products={catalog.products}/>}</section>
 <section className="store"><small>VISIT US</small><h2>Apple products at<br/>The Exchange TRX.</h2><p>Level 1.40 · The Exchange TRX · Kuala Lumpur</p></section>
 {recentlyViewed.length > 0 && <p className="muted-note">Recently viewed products are saved on this device.</p>}</div>;
}
