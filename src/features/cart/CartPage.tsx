import { Link } from "react-router-dom";
import { useAppState } from "../../app/state";
import { SquareImg } from "../../components/SquareImg";
const money = (value: number) => new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" }).format(value);
export default function CartPage() {
  const { cart, updateQuantity, removeFromCart } = useAppState();
  const total = cart.items.reduce((sum, item) => sum + item.price_snapshot * item.quantity, 0);
  return <div className="stack">
    <div className="page-title"><small>YOUR SELECTION</small><h1>Your bag</h1></div>
    {!cart.items.length
      ? <div className="state"><p>Your bag is waiting for something special.</p><Link className="btn primary" to="/shop">Continue shopping</Link></div>
      : <>
        {cart.items.map((item) => <article className="cart-line" key={item.variant_id}>
          <SquareImg className="cart-thumb" src={item.image_link} alt="" />
          <div className="cart-desc">
            <b>{item.title}</b>
            <small>{[item.color, item.size].filter(Boolean).join(" · ")}</small>
            <strong>{money(item.price_snapshot)}</strong>
            <small className="stock-note">Availability is confirmed by the store.</small>
            <div className="qty">
              <button disabled={item.quantity <= 1} onClick={() => updateQuantity(item.variant_id, item.quantity - 1)} aria-label="Decrease quantity">−</button>
              {item.quantity}
              <button onClick={() => updateQuantity(item.variant_id, item.quantity + 1)} aria-label="Increase quantity">+</button>
            </div>
          </div>
          <button className="remove" onClick={() => removeFromCart(item.variant_id)} aria-label="Remove item">Remove</button>
        </article>)}
        <section className="form-card voucher-shortcut">
          <div><b>Have a voucher?</b><p>Enter a store code to check eligibility.</p></div>
          <Link className="btn secondary" to="/vouchers">View vouchers</Link>
        </section>
        <div className="summary">
          <div><span>Subtotal estimate</span><b>{money(total)}</b></div>
          <small>The store confirms product availability and final order details after receiving your request.</small>
        </div>
      </>
    }
  </div>;
}
