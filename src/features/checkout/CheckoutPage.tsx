import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAppState } from "../../app/state";
import { BottomAction } from "../../app/BottomAction";
import { createOrder } from "./api/ordersApi";

const ORDER_SUBMISSION_ENABLED = import.meta.env.VITE_TRX_ORDERS_ATOMIC_ENABLED === "true";
function getIdempotencyKey(sessionId: string) {
  const storageKey = "trx_apps_checkout_idempotency_v1_" + sessionId;
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved && /^[0-9a-f-]{36}$/i.test(saved)) return saved;
    const created = crypto.randomUUID();
    localStorage.setItem(storageKey, created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
}
function clearIdempotencyKey(sessionId: string) {
  try { localStorage.removeItem("trx_apps_checkout_idempotency_v1_" + sessionId); } catch { /* Storage may be unavailable. */ }
}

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
  const [idempotencyKey] = useState(() => getIdempotencyKey(guestSession.session_id));

  async function submit() {
    if (!name.trim() || !phone.trim() || !address.trim() || !city.trim() || !postcode.trim()) {
      setMessage("Complete your contact and delivery details before continuing.");
      return;
    }
    if (!ORDER_SUBMISSION_ENABLED) {
      setMessage("Checkout is not activated yet. The inventory migration, approved stock data, and Edge Functions must be deployed and verified first.");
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
      clearIdempotencyKey(guestSession.session_id);
      clearCart();
      navigate("/orders/" + encodeURIComponent(order.order_number), { replace: true });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to create order.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="stack">
    <div className="page-title"><small>GUEST CHECKOUT</small><h1>Checkout</h1></div>
    {!cart.items.length ? <>
      <div className="notice">Your bag is empty. <Link to="/shop">Explore products</Link></div>
      <BottomAction><button className="btn primary wide" onClick={() => navigate("/shop")}>Explore products</button></BottomAction>
    </> : <>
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
        <p className="muted-note">Country: Malaysia · The store must confirm the fulfilment method and any applicable fees.</p>
      </section>
      <section className="form-card">
        <h2>Fulfilment</h2>
        <p>The store will confirm pickup or delivery arrangements and any applicable fees. Live courier integration is not connected.</p>
      </section>
      <section className="form-card">
        <h2>Payment</h2>
        <p>No online payment is collected in this app. The store will confirm the available manual payment method and instructions after accepting the order.</p>
      </section>
      <div className="notice"><div>
        <b>Order submission is gated.</b>
        <p>Atomic inventory reservation is implemented in this branch. Checkout remains disabled until the migration, approved stock data, and Edge Functions are deployed and verified.</p>
      </div></div>
      {message && <p role="status" className="muted-note">{message}</p>}
      <BottomAction>
        <button className="btn primary wide" disabled={busy || !ORDER_SUBMISSION_ENABLED} onClick={submit}>
          {busy ? "Submitting…" : "Place order"}
        </button>
      </BottomAction>
    </>}
  </div>;
}
