import { useState } from "react";
import { Link } from "react-router-dom";
import { useAppState } from "../../app/state";
import { createOrder } from "./api/ordersApi";
const ORDER_SUBMISSION_ENABLED = false;
export default function CheckoutPage() {
 const { cart, profile, updateProfile, guestSession } = useAppState();
 const [name, setName] = useState(profile.name); const [phone, setPhone] = useState(profile.phone); const [email, setEmail] = useState(profile.email);
 const [address, setAddress] = useState(profile.addresses.find((item) => item.isDefault)?.address ?? "");
 const [city, setCity] = useState(profile.addresses.find((item) => item.isDefault)?.city ?? "Kuala Lumpur");
 const [postcode, setPostcode] = useState(profile.addresses.find((item) => item.isDefault)?.postcode ?? "");
 const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
 async function submit() {
  if (!name.trim() || !phone.trim() || !address.trim() || !city.trim() || !postcode.trim()) { setMessage("Complete your contact and delivery details before continuing."); return; }
  if (!ORDER_SUBMISSION_ENABLED) { setMessage("Order submission is paused until backend inventory reservation is atomic. Your cart is safe; no order was submitted."); return; }
  setBusy(true); setMessage("");
  try {
   updateProfile({ ...profile, name, phone, email });
   const order = await createOrder({ guest_session_id: guestSession.session_id, customer_name: name, customer_phone: phone, customer_email: email || null,
    shipping_address: { address, city, postcode, country: "Malaysia" },
    items: cart.items.map(({ item_group_id, variant_id, quantity }) => ({ item_group_id, variant_id, quantity })) });
   setMessage(`Order ${order.order_number} created.`);
  } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to create order."); } finally { setBusy(false); }
 }
 return <div className="stack"><Link className="back" to="/cart">← Back to bag</Link><div className="page-title"><small>GUEST CHECKOUT</small><h1>Checkout</h1></div>
 {!cart.items.length ? <div className="notice">Your bag is empty. <Link to="/shop">Explore products</Link></div> : <>
 <section className="form-card"><h2>Contact details</h2><label>Full name<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name"/></label><label>Phone number<input value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel"/></label><label>Email (optional)<input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email"/></label></section>
 <section className="form-card"><h2>Delivery address</h2><label>Street address<textarea value={address} onChange={(e) => setAddress(e.target.value)}/></label><label>City<input value={city} onChange={(e) => setCity(e.target.value)}/></label><label>Postcode<input value={postcode} onChange={(e) => setPostcode(e.target.value)} inputMode="numeric"/></label><p className="muted-note">Country: Malaysia · Shipping fee and method require store confirmation.</p></section>
 <div className="notice"><div><b>Checkout temporarily paused.</b><p>The live <code>trx-orders</code> function checks stock but does not reserve/decrement it atomically. Order submission is disabled to prevent overselling. No payment will be taken.</p></div></div>
 {message && <p role="status" className="muted-note">{message}</p>}<button className="btn primary wide" disabled={busy || !ORDER_SUBMISSION_ENABLED} onClick={submit}>{busy ? "Submitting…" : "Place order"}</button>
 </>}</div>;
}
