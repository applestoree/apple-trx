import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAppState } from "../../app/state";
import { createOrder } from "./api/ordersApi";

const ORDER_SUBMISSION_ENABLED = import.meta.env.VITE_TRX_ORDERS_ATOMIC_ENABLED === "true";
export default function CheckoutPage() {
  const { cart, profile, updateProfile, guestSession, clearCart } = useAppState();
  const navigate = useNavigate();
  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState(profile.phone);
  const [email, setEmail] = useState(profile.email);
  const [address, setAddress] = useState(profile.addresses.find((item) => item.isDefault)?.address ?? "");
  const [city, setCity] = useState(profile.addresses.find((item) => item.isDefault)?.city ?? "Kuala Lumpur");
  const [postcode, setPostcode] = useState(profile.addresses.find((item) => item.isDefault)?.postcode ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  async function submit() {
    if (!name.trim() || !phone.trim() || !address.trim() || !city.trim() || !postcode.trim()) {
      setMessage("Complete your contact and delivery details before continuing.");
      return;
    }
    if (!ORDER_SUBMISSION_ENABLED) {
      setMessage("Checkout is not activated yet. The atomic inventory migration and Edge Function must be deployed and verified first.");
      return;
    }
    if (!cart.items.length || busy) return;

    setBusy(true);
    setMessage("");
    try {
      updateProfile({ ...profile, name: name.trim(), phone: phone.trim(), email: email.trim() });
      const order = await createOrder({
        guest_session_id: guestSession.session_id,
        idempotency_key: idempotencyKey,
        customer_name: name.trim(),
        customer_phone: phone.trim(),
        customer_email: email.trim() || null,
        shipping_address: { address: address.trim(), city: city.trim(), postcode: postcode.trim(), country: "Malaysia" },
        items: cart.items.map(({ item_group_id, variant_id, quantity }) => ({ item_group_id, variant_id, quantity })),
      });
      clearCart();
      navigate("/orders/" + encodeURIComponent(order.order_number), { replace: true });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to create order.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="stack">
    <Link className="back" to="/cart">← Back to bag</Link>
    <div className="page-title"><small>GUEST CHECKOUT</small><h1>Checkout</h1></div>
    {!cart.items.length ? <div className="notice">Your bag is empty. <Link to="/shop">Explore products</Link></div> : <>
      <section className="form-card">
        <h2>Contact details</h2>
        <label>Full name<input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required /></label>
        <label>Phone number<input value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" required /></label>
        <label>Email (optional)<input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" /></label>
      </section>
      <section className="form-card">
        <h2>Pickup / delivery details</h2>
        <label>Street address<textarea value={address} onChange={(event) => setAddress(event.target.value)} required /></label>
        <label>City<input value={city} onChange={(event) => setCity(event.target.value)} required /></label>
        <label>Postcode<input value={postcode} onChange={(event) => setPostcode(event.target.value)} inputMode="numeric" required /></label>
        <p className="muted-note">Country: Malaysia · Shipping or pickup method and fees require store confirmation.</p>
      </section>
      <div className="notice"><div>
        <b>Order submission is gated.</b>
        <p>The atomic reservation implementation is prepared in this branch. Checkout stays disabled until its database migration and Edge Function are deployed and verified on the selected Supabase project.</p>
      </div></div>
      {message && <p role="status" className="muted-note">{message}</p>}
      <button className="btn primary wide" disabled={busy || !ORDER_SUBMISSION_ENABLED} onClick={submit}>
        {busy ? "Submitting…" : "Place order"}
      </button>
    </>}
  </div>;
}
