import { useState } from "react";
import { Link } from "react-router-dom";
import { useAppState } from "../../app/state";

export function AddressPage() {
  const { profile, updateProfile } = useAppState();
  const [label, setLabel] = useState("Home");
  const [recipient, setRecipient] = useState(profile.name);
  const [phone, setPhone] = useState(profile.phone);
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("Kuala Lumpur");
  const [postcode, setPostcode] = useState("");
  const [message, setMessage] = useState("");

  function add() {
    if (!recipient.trim() || !phone.trim() || !address.trim() || !city.trim() || !postcode.trim()) {
      setMessage("Complete all required address fields.");
      return;
    }
    const next = {
      id: crypto.randomUUID(), label: label.trim() || "Address",
      recipient: recipient.trim(), phone: phone.trim(), address: address.trim(),
      city: city.trim(), postcode: postcode.trim(), isDefault: profile.addresses.length === 0,
    };
    updateProfile({ ...profile, addresses: [...profile.addresses, next] });
    setAddress("");
    setPostcode("");
    setMessage("Address saved on this device.");
  }

  function makeDefault(id: string) {
    updateProfile({ ...profile, addresses: profile.addresses.map((item) => ({ ...item, isDefault: item.id === id })) });
  }

  function remove(id: string) {
    const remaining = profile.addresses.filter((item) => item.id !== id);
    if (remaining.length && !remaining.some((item) => item.isDefault)) remaining[0] = { ...remaining[0], isDefault: true };
    updateProfile({ ...profile, addresses: remaining });
    setMessage("Address removed.");
  }

  return <div className="stack">
    <Link className="back" to="/profile">← Profile</Link>
    <div className="page-title"><small>YOUR DETAILS</small><h1>Address book</h1><p>Saved locally on this device.</p></div>
    {profile.addresses.length === 0
      ? <div className="state"><p>No saved addresses yet.</p><small>Add an address to speed up future checkout.</small></div>
      : profile.addresses.map((item) => <article className="form-card" key={item.id}>
          <div className="order-card-head"><b>{item.label}</b>{item.isDefault && <span className="status-pill">Default</span>}</div>
          <p>{item.recipient} · {item.phone}</p>
          <p>{item.address}, {item.city} {item.postcode}</p>
          <div className="inline-actions">
            {!item.isDefault && <button className="btn secondary" onClick={() => makeDefault(item.id)}>Set as default</button>}
            <button className="btn secondary" onClick={() => remove(item.id)}>Remove</button>
          </div>
        </article>)
    }
    <section className="form-card">
      <h2>Add an address</h2>
      <label>Address label<input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Home, Office…" /></label>
      <label>Recipient name<input value={recipient} onChange={(event) => setRecipient(event.target.value)} autoComplete="name" required /></label>
      <label>Phone number<input value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" required /></label>
      <label>Street address<textarea value={address} onChange={(event) => setAddress(event.target.value)} required /></label>
      <label>City<input value={city} onChange={(event) => setCity(event.target.value)} required /></label>
      <label>Postcode<input value={postcode} onChange={(event) => setPostcode(event.target.value)} inputMode="numeric" required /></label>
      {message && <p role="status">{message}</p>}
      <button className="btn primary wide" onClick={add}>Save address</button>
    </section>
  </div>;
}

export function EditProfilePage() {
  const { profile, updateProfile } = useAppState();
  const [name, setName] = useState(profile.name);
  const [email, setEmail] = useState(profile.email);
  const [phone, setPhone] = useState(profile.phone);
  const [message, setMessage] = useState("");

  function save() {
    if (!name.trim() || !phone.trim()) {
      setMessage("Name and phone number are required.");
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setMessage("Enter a valid email address.");
      return;
    }
    updateProfile({ ...profile, name: name.trim(), email: email.trim(), phone: phone.trim() });
    setMessage("Profile saved on this device.");
  }

  return <div className="stack">
    <Link className="back" to="/profile">← Cancel</Link>
    <div className="page-title"><small>YOUR ACCOUNT</small><h1>Edit profile</h1></div>
    <section className="form-card">
      <label>Full name<input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required /></label>
      <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" /></label>
      <label>Phone<input value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" required /></label>
      {message && <p role="status">{message}</p>}
      <button className="btn primary wide" onClick={save}>Save changes</button>
    </section>
  </div>;
}

export function NotificationPage() {
  return <div className="stack">
    <div className="page-title"><small>UPDATES</small><h1>Notifications</h1><p>Order and store updates.</p></div>
    <section className="form-card">
      <h2>Notification center</h2>
      <div className="state"><p>You’re all caught up.</p><small>There are no notifications for this guest session.</small></div>
    </section>
    <p className="muted-note">Push, email, and WhatsApp notifications are not connected. This page will show updates after a notification provider and delivery workflow are configured.</p>
  </div>;
}

export function VoucherPage() {
  const [code, setCode] = useState("");
  return <div className="stack">
    <Link className="back" to="/cart">← Back to bag</Link>
    <div className="page-title"><small>OFFERS</small><h1>Vouchers</h1><p>Apply a store voucher at checkout.</p></div>
    <section className="form-card">
      <label>Voucher code<input value={code} onChange={(event) => setCode(event.target.value.toUpperCase().replace(/\s/g, ""))} placeholder="Enter code" autoCapitalize="characters" /></label>
      <button className="btn secondary wide" disabled={!code.trim()}>Apply voucher</button>
      <p role="status">Voucher validation is not available yet. No discount will be applied until the store provides a verified voucher API.</p>
    </section>
    <div className="state"><p>No available vouchers.</p><small>Available offers will appear here when published by the store.</small></div>
  </div>;
}

export function HelpCenterPage() {
  return <div className="stack">
    <div className="page-title"><small>SUPPORT</small><h1>Help center</h1><p>Information about shopping with TRX Apps.</p></div>
    <section className="form-card">
      <h2>Shopping and orders</h2>
      <details><summary>How do I place an order?</summary><p>Add products to your bag and complete guest checkout. Order placement will become available after the store's inventory reservation service is activated.</p></details>
      <details><summary>How is stock confirmed?</summary><p>Stock is checked again by the store when an order is submitted. A successful reservation prevents another order from taking the same units.</p></details>
      <details><summary>Where can I see my order status?</summary><p>Open Profile, then My orders. Status updates appear when the store updates your order.</p></details>
      <details><summary>Can I track a courier?</summary><p>Order status is available in the app. Live courier location and tracking numbers are not connected yet.</p></details>
    </section>
    <section className="form-card">
      <h2>Visit the store</h2>
      <p>Apple products at The Exchange TRX</p>
      <p>Level 1.40, The Exchange TRX, Persiaran TRX, Tun Razak Exchange, Kuala Lumpur, Malaysia.</p>
      <p>Daily · 10:00 AM – 10:00 PM</p>
    </section>
    <p className="muted-note">A direct support contact channel has not been configured for this app yet.</p>
  </div>;
}
