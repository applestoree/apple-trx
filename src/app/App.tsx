import { useEffect } from "react";
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Heart, Home, Search, ShoppingBag, UserRound } from "lucide-react";
import { AppStateProvider, useAppState } from "./state";
import HomePage from "../features/catalog/pages/HomePage";
import ShopPage from "../features/catalog/pages/ShopPage";
import ProductDetailPage from "../features/catalog/pages/ProductDetailPage";
import CartPage from "../features/cart/CartPage";
import CheckoutPage from "../features/checkout/CheckoutPage";
import ProfilePage from "../features/profile/ProfilePage";
import WishlistPage from "../features/profile/WishlistPage";
import { AddressPage, EditProfilePage, HelpCenterPage, NotificationPage, VoucherPage } from "../features/profile/LocalPages";
import { OrderDetailPage, OrderListPage, OrderTrackingPage } from "../features/orders/OrderPages";
import "../styles.css";

const checkoutEnabled = import.meta.env.VITE_TRX_ORDERS_ATOMIC_ENABLED === "true";

function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { cart } = useAppState();
  const count = cart.items.reduce((total, item) => total + item.quantity, 0);
  const mainPage = ["/", "/shop", "/profile"].includes(location.pathname);
  const standalone = !mainPage && !["/notifications", "/help"].includes(location.pathname);

  useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);

  return <div className="app">
    <header className="header">
      <Link className="brand" to="/">TRX <span>Apps</span></Link>
      <Link className="header-icon" to="/wishlist" aria-label="Wishlist"><Heart size={19}/></Link>
    </header>
    <main className="content">
      <Routes>
        <Route path="/" element={<HomePage/>}/>
        <Route path="/shop" element={<ShopPage/>}/>
        <Route path="/profile" element={<ProfilePage/>}/>
        <Route path="/product/:item_group_id" element={<ProductDetailPage/>}/>
        <Route path="/cart" element={<CartPage/>}/>
        <Route path="/checkout" element={<CheckoutPage/>}/>
        <Route path="/orders" element={<OrderListPage/>}/>
        <Route path="/orders/latest" element={<Navigate to="/orders" replace/>}/>
        <Route path="/orders/:id/track" element={<OrderTrackingPage/>}/>
        <Route path="/orders/:id" element={<OrderDetailPage/>}/>
        <Route path="/addresses" element={<AddressPage/>}/>
        <Route path="/profile/edit" element={<EditProfilePage/>}/>
        <Route path="/notifications" element={<NotificationPage/>}/>
        <Route path="/wishlist" element={<WishlistPage/>}/>
        <Route path="/vouchers" element={<VoucherPage/>}/>
        <Route path="/help" element={<HelpCenterPage/>}/>
        <Route path="/login" element={<Navigate to="/" replace/>}/>
        <Route path="/register" element={<Navigate to="/" replace/>}/>
        <Route path="*" element={<div className="state"><h2>Page not found</h2><Link to="/">Back to home</Link></div>}/>
      </Routes>
    </main>
    {mainPage
      ? <nav className="bottom-nav" aria-label="Main navigation">
          <NavLink to="/" end><Home/><span>Home</span></NavLink>
          <NavLink to="/shop"><Search/><span>Shop</span></NavLink>
          <NavLink to="/cart"><ShoppingBag/><span>Cart</span>{count > 0 && <i>{count}</i>}</NavLink>
          <NavLink to="/profile"><UserRound/><span>Profile</span></NavLink>
        </nav>
      : standalone
        ? <div className="bottom-action">
            {location.pathname === "/cart"
              ? <><button className="btn secondary" onClick={() => navigate("/shop")}>Continue shopping</button><button className="btn primary" disabled={!count} onClick={() => navigate("/checkout")}>Checkout</button></>
              : location.pathname === "/checkout"
                ? <><button className="btn secondary" onClick={() => navigate("/cart")}>Back</button><button className="btn primary" disabled={!checkoutEnabled || !count}>Place order</button></>
                : location.pathname === "/wishlist"
                  ? <button className="btn primary wide" onClick={() => navigate("/shop")}>Continue shopping</button>
                  : location.pathname.startsWith("/product/")
                    ? <button className="btn secondary wide" onClick={() => navigate("/cart")}>View bag ({count})</button>
                    : location.pathname.startsWith("/orders/")
                      ? <button className="btn secondary wide" onClick={() => navigate("/help")}>Contact support</button>
                      : <button className="btn secondary wide" onClick={() => navigate("/profile")}>Back to profile</button>}
          </div>
        : null}
  </div>;
}

export default function App() {
  return <AppStateProvider><BrowserRouter><Layout/></BrowserRouter></AppStateProvider>;
}
