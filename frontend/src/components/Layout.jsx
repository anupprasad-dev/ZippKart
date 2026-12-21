import { useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { BagIcon, BoxIcon, CashIcon, HeartIcon, Logo, ReturnIcon, SearchIcon, StarIcon, UserIcon } from "./icons.jsx";
import { useLoad } from "./ui.jsx";

const DASH_LINKS = {
  delivery: [["/delivery", "My Deliveries"]],
  seller: [["/seller/products", "My Products"], ["/seller/orders", "Orders"], ["/seller/coupons", "Coupons"], ["/seller/earnings", "Earnings"]],
  admin: [["/admin", "Dashboard"], ["/admin/orders", "Orders"], ["/admin/products", "Products"], ["/admin/categories", "Categories"],
          ["/admin/users", "Users"], ["/admin/delivery", "Delivery"], ["/admin/commission", "Commission"], ["/admin/refunds", "Refunds"],
          ["/admin/coupons", "Coupons"], ["/admin/reviews", "Reviews"]],
};
const ROLE_NAME = { delivery: "Delivery partner", seller: "Seller", admin: "Admin" };

export const Wordmark = ({ size }) => (
  <span className="flex items-center gap-2">
    <Logo size={size} />
    <span className="font-display text-[22px] font-extrabold tracking-tight">Zippkart</span>
  </span>
);

// ---------- shop (customers and visitors) ----------
function StoreHeader() {
  const { user, logout, cartCount } = useAuth();
  const [params] = useSearchParams();
  const [text, setText] = useState(params.get("search") || "");
  const navigate = useNavigate();
  const categories = useLoad("/categories/").data || [];
  const selected = params.get("category") || "";

  const search = (e) => {
    e.preventDefault();
    navigate(text.trim() ? `/?search=${encodeURIComponent(text.trim())}` : "/");
  };
  const action = "relative flex items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 hover:text-brand";
  const label = "hidden lg:inline";

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <Link to="/" aria-label="Zippkart home"><Wordmark /></Link>
        <form onSubmit={search} className="order-last flex w-full items-center rounded-full border border-slate-200 bg-slate-50 pl-4 focus-within:border-brand focus-within:bg-white sm:order-none sm:mx-4 sm:w-auto sm:flex-1">
          <SearchIcon className="shrink-0 text-slate-400" />
          <input className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm outline-none placeholder:text-slate-400" placeholder="Search for products and shops"
            value={text} onChange={(e) => setText(e.target.value)} aria-label="Search products" />
          <button className="m-1 rounded-full bg-brand px-4 py-1.5 text-sm font-semibold text-white hover:bg-brand-dark">Search</button>
        </form>
        <nav className="ml-auto flex items-center gap-1 sm:ml-0">
          {user?.role === "customer" && (
            <>
              <NavLink to="/wishlist" end className={action}><HeartIcon /><span className={label}>Wishlist</span></NavLink>
              <NavLink to="/orders" end className={action}><BoxIcon /><span className={label}>My Orders</span></NavLink>
              <NavLink to="/cart" end className={action} aria-label={cartCount > 0 ? `Cart (${cartCount})` : "Cart"}>
                <BagIcon /><span className={label}>Cart</span>
                {cartCount > 0 && <span className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-extrabold text-ink">{cartCount}</span>}
              </NavLink>
            </>
          )}
          {user && user.role !== "customer" && (
            <Link to={DASH_LINKS[user.role][0][0]} className={action}><UserIcon /><span>{ROLE_NAME[user.role]} area</span></Link>
          )}
          {user ? (
            <button className="btn-light ml-1" onClick={() => { navigate("/"); logout(); }}>Logout</button>
          ) : (
            <Link to="/login" className="btn ml-1">Login</Link>
          )}
        </nav>
      </div>
      <div className="border-t border-slate-100">
        <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-1.5 text-sm font-semibold">
          {[{ id: "", name: "All products" }, ...categories].map((c) => (
            <Link key={c.id} to={c.id ? `/?category=${c.id}` : "/"}
              className={`shrink-0 rounded-full px-3 py-1.5 ${selected === String(c.id) ? "bg-brand-soft text-brand" : "text-slate-600 hover:text-brand"}`}>
              {c.name}
            </Link>
          ))}
        </div>
      </div>
    </header>
  );
}

function Footer() {
  const { user } = useAuth();
  const point = "flex items-start gap-3";
  return (
    <footer className="mt-16 bg-ink text-slate-300">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 md:grid-cols-[1.3fr_1fr_1fr]">
        <div className="space-y-3">
          <span className="flex items-center gap-2 text-white"><Logo size={30} /><span className="font-display text-xl font-extrabold">Zippkart</span></span>
          <p className="max-w-sm text-sm leading-relaxed text-slate-400">A marketplace where independent sellers list their products and you pay in cash when the order reaches your door.</p>
        </div>
        <div className="space-y-3 text-sm">
          <h2 className="font-display text-base font-bold text-white">Shopping with us</h2>
          <p className={point}><CashIcon className="mt-0.5 shrink-0 text-accent" />Cash on delivery on every order. Nothing to pay online.</p>
          <p className={point}><ReturnIcon className="mt-0.5 shrink-0 text-accent" />Return within 7 days of delivery. Your refund is paid back in cash or UPI.</p>
          <p className={point}><StarIcon className="mt-0.5 shrink-0 text-accent" />Only people who received a product can review it.</p>
        </div>
        <div className="space-y-3 text-sm">
          <h2 className="font-display text-base font-bold text-white">Sell on Zippkart</h2>
          <p className="text-slate-400">Open your shop, add products with photos, make your own coupons and let our delivery partners pick up the orders.</p>
          {!user && <Link to="/register" className="btn-accent">Become a seller</Link>}
        </div>
      </div>
      <p className="border-t border-white/10 py-4 text-center text-xs text-slate-500">© {new Date().getFullYear()} Zippkart</p>
    </footer>
  );
}

export function StoreLayout() {
  const { search } = useLocation();
  return (
    <div className="flex min-h-screen flex-col">
      <StoreHeader key={search} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6"><Outlet /></main>
      <Footer />
    </div>
  );
}

// ---------- seller, admin and delivery partner ----------
export function DashLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const links = DASH_LINKS[user?.role] || [];
  const item = ({ isActive }) =>
    `block whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? "bg-brand-soft text-brand" : "text-slate-600 hover:bg-slate-100 hover:text-ink"}`;
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[15rem_1fr]">
      <aside className="border-b border-slate-200 bg-white lg:sticky lg:top-0 lg:h-screen lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between gap-3 px-4 py-3 lg:flex-col lg:items-start lg:gap-1 lg:px-5 lg:py-5">
          <Link to="/" aria-label="Go to the shop"><Wordmark size={30} /></Link>
          <p className="text-sm font-semibold text-slate-500">{ROLE_NAME[user?.role]}{user?.shop_name ? `: ${user.shop_name}` : ""}</p>
          <button className="btn-light lg:hidden" onClick={() => { navigate("/"); logout(); }}>Logout</button>
        </div>
        <nav aria-label="Dashboard" className="flex gap-1 overflow-x-auto px-3 pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
          {links.map(([to, name]) => <NavLink key={to} to={to} end className={item}>{name}</NavLink>)}
        </nav>
        <div className="hidden px-4 pt-6 lg:block">
          <button className="btn-light w-full" onClick={() => { navigate("/"); logout(); }}>Logout</button>
        </div>
      </aside>
      <main className="min-w-0 px-4 py-6 lg:px-8"><div className="mx-auto max-w-5xl"><Outlet /></div></main>
    </div>
  );
}
