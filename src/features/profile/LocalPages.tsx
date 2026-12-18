import { useState } from "react";
import { Link } from "react-router-dom";
import { useAppState } from "../../app/state";
export function AddressPage() {
 const { profile, updateProfile } = useAppState(); const [address, setAddress] = useState(""); const [city, setCity] = useState("Kuala Lumpur"); const [postcode, setPostcode] = useState("");
 function add() { if (!address.trim() || !postcode.trim()) return; updateProfile({ ...profile, addresses: [...profile.addresses, { id: crypto.randomUUID(), label: "Address", recipient: profile.name, phone: profile.phone, address, city, postcode, isDefault: profile.addresses.length === 0 }] }); setAddress(""); setPostcode(""); }
 return <div className="stack"><Link className="back" to="/profile">← Profile</Link><div className="page-title"><h1>Addresses</h1></div>
 {profile.addresses.map((item) => <article className="form-card" key={item.id}><b>{item.label} {item.isDefault ? "· Default" : ""}</b><p>{item.recipient}<br/>{item.address}, {item.city} {item.postcode}</p></article>)}
 <section className="form-card"><h2>Add address</h2><label>Street address<textarea value={address} onChange={(e) => setAddress(e.target.value)}/></label><label>City<input value={city} onChange={(e) => setCity(e.target.value)}/></label><label>Postcode<input value={postcode} onChange={(e) => setPostcode(e.target.value)}/></label><button className="btn primary" onClick={add}>Save address locally</button></section></div>;
}
export function EditProfilePage() {
 const { profile, updateProfile } = useAppState(); const [name, setName] = useState(profile.name); const [email, setEmail] = useState(profile.email); const [phone, setPhone] = useState(profile.phone);
 return <div className="stack"><Link className="back" to="/profile">← Cancel</Link><div className="page-title"><h1>Edit profile</h1></div><section className="form-card">
 <label>Full name<input value={name} onChange={(e) => setName(e.target.value)}/></label><label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)}/></label><label>Phone<input value={phone} onChange={(e) => setPhone(e.target.value)}/></label>
 <button className="btn primary wide" onClick={() => updateProfile({ ...profile, name, email, phone })}>Save changes</button></section></div>;
}
export function NotificationPage() { return <div className="stack"><div className="page-title"><h1>Notifications</h1></div><div className="state"><p>You’re all caught up.</p><small>Order and promotional notifications will appear when a notification service is connected.</small></div></div>; }
export function VoucherPage() {
 const [code, setCode] = useState("");
 return <div className="stack"><div className="page-title"><h1>Vouchers</h1></div><section className="form-card"><label>Enter voucher code<input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())}/></label><button className="btn secondary" disabled={!code.trim()} onClick={() => window.alert("Voucher validation is not connected yet.")}>Apply voucher</button></section><div className="state"><p>No available vouchers.</p><small>Voucher validation requires a verified backend contract.</small></div></div>;
}
export function HelpCenterPage() { return <div className="stack"><div className="page-title"><h1>Help center</h1><p>How can we help?</p></div><section className="form-card"><h2>Shopping and orders</h2><p>Order status and delivery updates become available after an order is confirmed by the store.</p></section><section className="form-card"><h2>Store information</h2><p>Level 1.40 · The Exchange TRX · Kuala Lumpur, Malaysia.</p></section></div>; }
