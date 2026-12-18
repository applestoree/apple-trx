import { Link } from "react-router-dom";
import { useAppState } from "../../app/state";

export default function ProfilePage() {
  const { profile, clearGuestData } = useAppState();
  return <div className="stack">
    <div className="page-title"><small>YOUR ACCOUNT</small><h1>Profile</h1></div>
    <section className="profile">
      <div className="avatar">{(profile.name || "G").slice(0, 1).toUpperCase()}</div>
      <div><b>{profile.name || "Guest"}</b><p>Guest profile · Saved on this device</p></div>
    </section>
    <section className="form-card">
      <h2>Account</h2>
      <div className="menu">
        <Link to="/profile/edit">Personal details <span>→</span></Link>
        <Link to="/orders">My orders <span>→</span></Link>
        <Link to="/addresses">Address book <span>→</span></Link>
      </div>
    </section>
    <section className="form-card">
      <h2>Your collection</h2>
      <div className="menu">
        <Link to="/wishlist">Wishlist <span>→</span></Link>
        <Link to="/vouchers">Vouchers <span>→</span></Link>
        <Link to="/notifications">Notifications <span>→</span></Link>
      </div>
    </section>
    <section className="form-card">
      <h2>Support</h2>
      <div className="menu"><Link to="/help">Help center <span>→</span></Link></div>
    </section>
    <button className="btn secondary wide" onClick={() => {
      if (window.confirm("Clear all TRX Apps guest data from this device? This also removes access to locally stored guest order history.")) clearGuestData();
    }}>Clear guest data</button>
    <p className="disclaimer">TRX Apps is an independent retail experience and is not an official Apple application.</p>
  </div>;
}
