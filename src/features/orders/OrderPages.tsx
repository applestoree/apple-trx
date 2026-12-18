import { Link, useParams } from "react-router-dom";
export function OrderDetailPage() {
 const { id = "" } = useParams();
 return <div className="stack"><div className="page-title"><small>ORDER DETAILS</small><h1>Order information</h1></div><div className="notice"><div><b>Order details are not available.</b><p>Order lookup by reference is not exposed by the current backend. Reference: {id}</p></div></div><Link className="btn secondary" to="/help">Contact support</Link><Link to="/shop">Continue shopping</Link></div>;
}
export function OrderTrackingPage() {
 const { id = "" } = useParams();
 return <div className="stack"><div className="page-title"><small>TRACKING</small><h1>Order tracking</h1></div><div className="notice"><div><b>Tracking is not connected.</b><p>No verified courier or order-status read endpoint is available for order {id}.</p></div></div><Link className="btn secondary" to={`/orders/${encodeURIComponent(id)}`}>Order details</Link></div>;
}
