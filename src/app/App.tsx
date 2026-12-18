import { useEffect, useRef, useState } from "react";
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, Heart, Home, Search, ShoppingBag, UserRound } from "lucide-react";
import { AppStateProvider, useAppState } from "./state";
import { BottomActionSlotContext } from "./BottomAction";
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

function getBackFallback(pathname: string): string {
  if (pathname === "/checkout" || pathname === "/vouchers") return "/cart";
  if (pathname.startsWith("/orders/") && pathname.endsWith("/track")) {
    return pathname.slice(0, -"/track".length);
  }
  if (pathname.startsWith("/orders/")) return "/orders";
  if (["/orders", "/addresses", "/profile/edit", "/notifications", "/help"].includes(pathname)) return "/profile";
  if (pathname.startsWith("/product/")) return "/shop";
  return "/";
}

function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { cart } = useAppState();
  const contentRef = useRef<HTMLElement | null>(null);
  const [bottomActionSlot, setBottomActionSlot] = useState<HTMLDivElement | null>(null);
  const count = cart.items.reduce((total, item) => total + item.quantity, 0);
  const mainPage = ["/", "/shop", "/profile"].includes(location.pathname);
  const standalone = !mainPage && !["/notifications", "/help"].includes(location.pathname);
  const portalBottomAction =
    location.pathname.startsWith("/product/") ||
    location.pathname === "/checkout" ||
    location.pathname === "/addresses" ||
    location.pathname === "/profile/edit" ||
    /^\/orders\/[^/]+$/.test(location.pathname);

  useEffect(() => {
    contentRef.current?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }, [location.pathname]);

  function handleBack() {
    if (location.key !== "default") {
      navigate(-1);
      return;
    }
    navigate(getBackFallback(location.pathname), { replace: true });
  }

  return <div className="app">
    <header className="header">
      {mainPage
        ? <Link className="brand" to="/">TRX <span>Apps</span></Link>
        : <div className="header-left">
            <button type="button" className="header-icon" onClick={handleBack} aria-label="Back">
              <ArrowLeft size={19}/>
            </button>
            <Link className="brand" to="/">TRX <span>Apps</span></Link>
          </div>}
      <div className="header-actions">
        <Link className="header-icon" to="/wishlist" aria-label="Wishlist"><Heart size={19}/></Link>
        <Link className="header-icon" to="/cart" aria-label={count > 0 ? `Cart (${count})` : "Cart"}>
          <ShoppingBag size={19}/>
          {count > 0 && <i>{count}</i>}
        </Link>
      </div>
    </header>
    <main ref={contentRef} className="content">
      <BottomActionSlotContext.Provider value={bottomActionSlot}>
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
      </BottomActionSlotContext.Provider>
    </main>
    {mainPage
      ? <nav className="bottom-nav" aria-label="Main navigation">
          <NavLink to="/" end><Home/><span>Home</span></NavLink>
          <NavLink to="/shop"><Search/><span>Shop</span></NavLink>
          <NavLink to="/profile"><UserRound/><span>Profile</span></NavLink>
        </nav>
      : standalone
        ? <div className="bottom-action">
            <div ref={setBottomActionSlot} className="bottom-action-slot"/>
            {!portalBottomAction && (
              location.pathname === "/cart"
                ? <><button className="btn secondary" onClick={() => navigate("/shop")}>Continue shopping</button><button className="btn primary" disabled={!count} onClick={() => navigate("/checkout")}>Checkout</button></>
                : location.pathname === "/wishlist"
                  ? <button className="btn primary wide" onClick={() => navigate("/shop")}>Continue shopping</button>
                  : location.pathname === "/orders" || location.pathname.startsWith("/orders/")
                    ? <button className="btn secondary wide" onClick={() => navigate("/help")}>Contact support</button>
                    : <button className="btn primary wide" onClick={() => navigate("/shop")}>Continue shopping</button>
            )}
          </div>
        : null}
  </div>;
}

export default function App() {
  return <AppStateProvider><BrowserRouter><Layout/></BrowserRouter></AppStateProvider>;
}
