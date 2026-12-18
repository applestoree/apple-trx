import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAppState } from "../../app/state";
import { BottomAction } from "../../app/BottomAction";
import { clearCheckoutKey, getOrCreateCheckoutKey, isValidOptionalEmail } from "./checkoutUtils";
import { createOrder, type PaymentMethod } from "./api/ordersApi";

const ORDER_SUBMISSION_ENABLED = import.meta.env.VITE_TRX_ORDERS_ATOMIC_ENABLED === "true";
const PICKUP_LOCATION = "L1.40, The Exchange TRX, Persiaran TRX, Tun Razak Exchange, Kuala Lumpur, Malaysia";

export default function CheckoutPage() {
  const { cart, profile, updateProfile, guestSession, clearCart } = useAppState();
  const navigate = useNavigate();
  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState(profile.phone);
  const [email, setEmail] = useState(profile.email);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [idempotency] = useState(() => getOrCreateCheckoutKey(guestSession.session_id));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || !phone.trim()) {
      setMessage("Complete your contact details before continuing.");
      return;
    }
    if (!isValidOptionalEmail(email)) {
      setMessage("Enter a valid email address or leave the optional field blank.");
      return;
    }
    if (!idempotency.persisted || !idempotency.key) {
      setMessage("Secure checkout retry protection is unavailable in this browser. Enable browser storage before submitting. No order request was sent.");
      return;
    }
    if (!ORDER_SUBMISSION_ENABLED) {
      setMessage("Checkout is not activated. Order submission remains disabled until controlled checkout acceptance checks are complete.");
      return;
    }
    if (!cart.items.length || busy) return;

    setBusy(true);
    setMessage("");
    try {
      updateProfile({ ...profile, name: name.trim(), phone: phone.trim(), email: email.trim() });
      const order = await createOrder({
        guest_session_id: guestSession.session_id,
        idempotency_key: idempotency.key,
        customer_name: name.trim(),
        customer_phone: phone.trim(),
        customer_email: email.trim() || null,
        shipping_address: {
          address: PICKUP_LOCATION,
          city: "Kuala Lumpur",
          country: "Malaysia",
        },
        payment_method: paymentMethod,
        shipping_method: "pickup",
        items: cart.items.map(({ item_group_id, variant_id, quantity }) => ({ item_group_id, variant_id, quantity })),
      });
      clearCheckoutKey(guestSession.session_id);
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
      <BottomAction><button type="button" className="btn primary wide" onClick={() => navigate("/shop")}>Explore products</button></BottomAction>
    </> : <>
      <form id="checkout-form" onSubmit={submit} noValidate={false}>
        <section className="form-card">
          <h2>Contact details</h2>
          <label>Full name<input name="customer_name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={160} required /></label>
          <label>Phone number<input name="customer_phone" value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" maxLength={40} required /></label>
          <label>Email (optional)<input name="customer_email" value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" maxLength={254} /></label>
        </section>
        <section className="form-card">
          <h2>Pickup location</h2>
          <p>{PICKUP_LOCATION}</p>
          <p className="muted-note">The store will confirm your pickup arrangements after reviewing the order.</p>
        </section>
        <section className="form-card">
          <h2>Payment method</h2>
          <label>Choose how you would like to pay
            <select name="payment_method" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as PaymentMethod)}>
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="duitnow_qr">DuitNow QR</option>
            </select>
          </label>
          <p className="muted-note">No online payment is collected in this app. The store will confirm payment instructions after accepting the order.</p>
        </section>
        <section className="form-card">
          <h2>Order confirmation</h2>
          <p>Submitting this request does not collect payment or reserve stock. The store will confirm product availability, final order details, and pickup arrangements.</p>
        </section>
        <div className="notice"><div>
          <b>Order submission is gated.</b>
          <p>Checkout remains disabled until controlled checkout acceptance checks are complete. No payment is collected by this app.</p>
        </div></div>
        {message && <p role="alert" aria-live="polite" className="muted-note">{message}</p>}
      </form>
      <BottomAction>
        <button type="submit" form="checkout-form" className="btn primary wide" disabled={busy || !ORDER_SUBMISSION_ENABLED || !idempotency.persisted || !idempotency.key}>
          {busy ? "Submitting…" : "Place order"}
        </button>
      </BottomAction>
    </>}
  </div>;
}
