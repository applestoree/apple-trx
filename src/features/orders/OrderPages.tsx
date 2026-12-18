import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAppState } from "../../app/state";
import { BottomAction } from "../../app/BottomAction";
import { getOrder, listOrders, type Order } from "../checkout/api/ordersApi";

const money = (value: number) => new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" }).format(value);
const date = (value: string) => new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kuala_Lumpur" }).format(new Date(value));
const titleCase = (value: string) => value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

export function OrderListPage() {
  const { guestSession } = useAppState();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setOrders(await listOrders(guestSession.session_id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load your orders.");
    } finally {
      setLoading(false);
    }
  }, [guestSession.session_id]);
  useEffect(() => { void load(); }, [load]);

  return <div className="stack">
    <div className="page-title"><small>YOUR PURCHASES</small><h1>My orders</h1><p>Orders placed from this device.</p></div>
    {loading ? <div className="state" role="status">Loading your orders…</div> :
      error ? <div className="state" role="alert"><p>{error}</p><button className="btn secondary" onClick={() => void load()}>Try again</button></div> :
      orders.length === 0 ? <div className="state"><p>No orders yet.</p><small>Your completed checkout orders will appear here.</small><Link className="btn primary" to="/shop">Explore products</Link></div> :
      orders.map((order) => <Link className="form-card order-card" key={order.id} to={"/orders/" + encodeURIComponent(order.order_number)}>
        <div className="order-card-head"><b>{order.order_number}</b><span className="status-pill">{titleCase(order.status)}</span></div>
        <p>{date(order.created_at)} · {order.items.reduce((sum, item) => sum + item.quantity, 0)} item(s)</p>
        <strong>{money(Number(order.total_myr))}</strong>
      </Link>)
    }
  </div>;
}

export function OrderDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { guestSession } = useAppState();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try { setOrder(await getOrder(guestSession.session_id, id)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to load this order."); }
    finally { setLoading(false); }
  }, [guestSession.session_id, id]);
  useEffect(() => { void load(); }, [load]);

  if (loading) return <>
    <div className="state" role="status">Loading order details…</div>
    <BottomAction><button className="btn secondary wide" onClick={() => navigate("/help")}>Contact support</button></BottomAction>
  </>;
  if (error || !order) return <div className="stack">
    <div className="page-title"><small>ORDER DETAILS</small><h1>Order information</h1></div>
    <div className="state" role="alert"><p>{error || "Order not found."}</p><button className="btn secondary" onClick={() => void load()}>Try again</button></div>
    <BottomAction><button className="btn secondary wide" onClick={() => navigate("/help")}>Contact support</button></BottomAction>
  </div>;

  return <div className="stack">
    <div className="page-title"><small>ORDER DETAILS</small><h1>{order.order_number}</h1><p>Placed {date(order.created_at)}</p></div>
    <section className="form-card"><div className="order-card-head"><h2>Order status</h2><span className="status-pill">{titleCase(order.status)}</span></div><p>Payment: {titleCase(order.payment_status)}</p><p>Fulfilment: {titleCase(order.shipping_status)}</p></section>
    <section className="form-card"><h2>Items</h2>{order.items.map((item) => <div className="order-item" key={item.variant_id}><div><b>{item.title}</b><small>{[item.color, item.size].filter(Boolean).join(" · ")} · Qty {item.quantity}</small></div><strong>{money(Number(item.line_total_myr))}</strong></div>)}</section>
    <section className="form-card"><h2>Customer and fulfilment</h2><p>{order.customer_name}</p><p>{order.customer_phone}</p><p>{order.customer_email || "No email provided"}</p><p>Method: {titleCase(order.shipping_method || "pickup")}</p><p>{order.pickup_location || order.shipping_address?.address}</p><p>Payment method: {titleCase(order.payment_method || "cash")}</p></section>
    <section className="summary"><div><span>Subtotal</span><b>{money(Number(order.subtotal_myr ?? order.total_myr))}</b></div><div><span>Discount</span><b>{money(Number(order.discount_myr ?? 0))}</b></div><div><span>Shipping</span><b>{money(Number(order.shipping_fee_myr ?? 0))}</b></div><div><strong>Total</strong><strong>{money(Number(order.total_myr))}</strong></div></section>
    <BottomAction>
      <button className="btn secondary" onClick={() => navigate("/help")}>Contact support</button>
      <button className="btn primary" onClick={() => navigate("/orders/" + encodeURIComponent(order.order_number) + "/track")}>Track order</button>
    </BottomAction>
  </div>;
}

export function OrderTrackingPage() {
  const { id = "" } = useParams();
  const { guestSession } = useAppState();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try { setOrder(await getOrder(guestSession.session_id, id)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to load tracking status."); }
    finally { setLoading(false); }
  }, [guestSession.session_id, id]);
  useEffect(() => { void load(); }, [load]);

  const steps = ["pending", "confirmed", "processing", "shipped", "completed"];
  const activeIndex = steps.indexOf(order?.status ?? "pending");
  return <div className="stack">
    <div className="page-title"><small>ORDER TRACKING</small><h1>Track order</h1><p>{id}</p></div>
    {loading ? <div className="state" role="status">Loading tracking status…</div> :
      error || !order ? <div className="state" role="alert"><p>{error || "Order not found."}</p><button className="btn secondary" onClick={() => void load()}>Try again</button></div> :
      order.status === "cancelled" ? <div className="notice"><b>This order was cancelled.</b><p>Please contact the store if you need assistance with this order.</p></div> :
      <section className="form-card"><h2>Order timeline</h2>{steps.map((step, index) => <div className={"timeline-step " + (index <= activeIndex ? "complete" : "")} key={step}><span className="timeline-dot"/><div><b>{titleCase(step)}</b><small>{index === activeIndex ? "Current order status" : index < activeIndex ? "Completed" : "Awaiting update"}</small></div></div>)}</section>
    }
    <section className="form-card"><h2>Fulfilment updates</h2><p>Current status: {order ? titleCase(order.shipping_status) : "Unavailable"}</p><p>Live courier location and tracking number are not connected to this store yet. This page reflects the latest order status recorded by the store.</p></section>
  </div>;
}
