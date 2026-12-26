import { lazy, Suspense, useEffect, useState } from "react";
import Notifications from "./Notifications.jsx";
import { SITE } from "../lib/site.js";
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { BagIcon, BoxIcon, CashIcon, GridIcon, HeartIcon, HomeIcon, Logo, ReturnIcon, SearchIcon, StarIcon, UserIcon } from "./icons.jsx";
import { useLoad } from "./ui.jsx";

const DASH_LINKS = {
  delivery: [["/delivery", "My Deliveries"]],
  seller: [["/seller/products", "My Products"], ["/seller/orders", "Orders"], ["/seller/questions", "Questions"], ["/seller/coupons", "Coupons"], ["/seller/earnings", "Earnings"], ["/seller/shop", "Shop profile"]],
  admin: [["/admin", "Dashboard"], ["/admin/orders", "Orders"], ["/admin/products", "Products"], ["/admin/categories", "Categories"],
          ["/admin/users", "Users"], ["/admin/delivery", "Delivery"], ["/admin/commission", "Commission"], ["/admin/refunds", "Refunds"],
          ["/admin/coupons", "Coupons"], ["/admin/banners", "Banner"], ["/admin/reviews", "Reviews"]],
};
const ROLE_NAME = { delivery: "Delivery partner", seller: "Seller", admin: "Admin" };

export const Wordmark = ({ size }) => (
  <span className="flex items-center gap-2">
    <Logo size={size} />
    <span className="font-display text-[22px] font-extrabold tracking-tight">Zippkart</span>
  </span>
);

// A one-line announcement set by the admin. A visitor can close it for the rest of the visit.
function Announcement() {
  const banner = useLoad("/banner/").data;
  const [hidden, setHidden] = useState(null); // id of a banner closed in this tab
  const key = banner ? `zk_banner_${banner.id}` : "";
  let seen = false;
  try { seen = !!key && !!sessionStorage.getItem(key); } catch { /* storage blocked: show it */ }
  if (!banner || seen || hidden === banner.id) return null;
  const close = () => { setHidden(banner.id); try { sessionStorage.setItem(key, "1"); } catch { /* private mode: it just returns next visit */ } };
  return (
    <div className="bg-brand text-white" role="region" aria-label="Announcement">
      <div className="mx-auto flex max-w-7xl items-center justify-center gap-3 px-4 py-2 text-center text-sm font-semibold">
        <p>{banner.text}</p>
        {banner.link_url && <Link to={banner.link_url} className="shrink-0 rounded-full bg-accent px-3 py-0.5 text-xs font-extrabold text-ink hover:brightness-95">{banner.link_label}</Link>}
        <button onClick={close} aria-label="Close announcement" className="ml-1 shrink-0 text-lg leading-none text-white/80 hover:text-white">×</button>
      </div>
    </div>
  );
}

// ---------- shop (customers and visitors) ----------
function StoreHeader() {
  const { user, logout, cartCount } = useAuth();
  const [params] = useSearchParams();
  const [text, setText] = useState(params.get("search") || "");
  const navigate = useNavigate();
  const categories = useLoad("/categories/").data || [];
  const selected = params.get("category") || "";
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const search = (e) => {
    e.preventDefault();
    navigate(text.trim() ? `/?search=${encodeURIComponent(text.trim())}` : "/");
  };
  const action = "relative flex items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 hover:text-brand";
  const label = "hidden lg:inline";

  return (
    <header className={`sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur transition-shadow ${scrolled ? "shadow-[0_6px_20px_-12px_rgba(29,21,53,0.35)]" : ""}`}>
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <Link to="/" aria-label="Zippkart home"><Wordmark /></Link>
        <form onSubmit={search} className="order-last flex w-full items-center rounded-full border border-slate-200 bg-slate-50 pl-4 focus-within:border-brand focus-within:bg-white sm:order-none sm:mx-4 sm:w-auto sm:flex-1">
          <SearchIcon className="shrink-0 text-slate-400" />
          <input className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm outline-none placeholder:text-slate-400" placeholder="Search for products and shops"
            value={text} onChange={(e) => setText(e.target.value)} aria-label="Search products" />
          <button className="m-1 rounded-full bg-brand px-4 py-1.5 text-sm font-semibold text-white hover:bg-brand-dark">Search</button>
        </form>
        <nav className="ml-auto flex items-center gap-1 sm:ml-0">
          {user && <Notifications />}
          {user?.role === "customer" && (
            <>
              <NavLink to="/wishlist" end className={action}><HeartIcon /><span className={label}>Wishlist</span></NavLink>
              <NavLink to="/orders" end className={action}><BoxIcon /><span className={label}>My Orders</span></NavLink>
              <NavLink to="/account" className={action}><UserIcon /><span className={label}>Account</span></NavLink>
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
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-4 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} {SITE.name}</p>
          <nav aria-label="About and policies" className="flex flex-wrap gap-x-5 gap-y-1.5 font-medium">
            {[["/about", "About us"], ["/help", "Help and contact"], ["/returns", "Returns and refunds"], ["/terms", "Terms of use"], ["/privacy", "Privacy"]].map(([to, name]) => (
              <Link key={to} to={to} className="text-slate-400 hover:text-white">{name}</Link>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  );
}

// Phone-only bar with the five places a shopper goes most. Hidden on pages that have their own bottom bar.
function BottomNav() {
  const { user, cartCount } = useAuth();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const [open, setOpen] = useState(false);
  const categories = useLoad("/categories/").data || [];
  useEffect(() => { setOpen(false); }, [pathname, params]);
  if (user && user.role !== "customer") return null;
  if (pathname.startsWith("/product/") || pathname.startsWith("/checkout") || pathname.startsWith("/invoice")) return null;
  const item = ({ isActive }) => `relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${isActive ? "text-brand" : "text-slate-500"}`;
  return (
    <>
      {open && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-label="Categories">
          <button className="absolute inset-0 bg-ink/50" aria-label="Close categories" onClick={() => setOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[70vh] overflow-y-auto rounded-t-3xl bg-white p-5 pb-8">
            <div className="mb-3 flex items-center justify-between"><h2 className="font-display text-lg font-extrabold">Shop by category</h2><button className="text-2xl leading-none text-slate-500" onClick={() => setOpen(false)} aria-label="Close">×</button></div>
            <div className="grid grid-cols-2 gap-2">
              <Link to="/" className="rounded-xl bg-brand-soft px-4 py-3 text-sm font-bold text-brand">All products</Link>
              {categories.map((c) => <Link key={c.id} to={`/?category=${c.id}`} className="rounded-xl bg-slate-50 px-4 py-3 text-sm font-semibold hover:bg-brand-soft">{c.name}</Link>)}
            </div>
          </div>
        </div>
      )}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <NavLink to="/" end className={item}><HomeIcon /><span>Home</span></NavLink>
        <button type="button" onClick={() => setOpen(true)} className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-semibold text-slate-500"><GridIcon /><span>Categories</span></button>
        <NavLink to={user ? "/wishlist" : "/login"} className={item}><HeartIcon /><span>Wishlist</span></NavLink>
        <NavLink to={user ? "/cart" : "/login"} className={item}>
          <span className="relative"><BagIcon />{cartCount > 0 && <span className="absolute -right-2.5 -top-1.5 grid min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-extrabold text-ink">{cartCount}</span>}</span><span>Cart</span>
        </NavLink>
        <NavLink to={user ? "/account" : "/login"} className={item}><UserIcon /><span>{user ? "Account" : "Login"}</span></NavLink>
      </nav>
    </>
  );
}

const AuthModal = lazy(() => import("../pages/AuthPages.jsx").then((m) => ({ default: m.AuthModal })));
const ASK_AFTER = 10000; // a visitor who is not logged in is asked once, 10 seconds after the shop opens

export function StoreLayout() {
  const { search, pathname, state } = useLocation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [auto, setAuto] = useState(false);
  const onAuthRoute = pathname === "/login" || pathname === "/register";

  useEffect(() => {
    if (user || onAuthRoute || sessionStorage.getItem("zk_asked")) return;
    let timer;
    const ask = () => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "");
      if (typing) { timer = setTimeout(ask, 3000); return; } // do not interrupt someone who is typing
      sessionStorage.setItem("zk_asked", "1");
      setAuto(true);
    };
    timer = setTimeout(ask, ASK_AFTER);
    return () => clearTimeout(timer);
  }, [user, onAuthRoute]);

  const closeAuth = (loggedIn) => {
    sessionStorage.setItem("zk_asked", "1");
    setAuto(false);
    if (onAuthRoute && !loggedIn) navigate("/", { replace: true });
  };
  const showModal = !user && (onAuthRoute || auto);
  return (
    <div className="flex min-h-screen flex-col">
      <Announcement />
      <StoreHeader key={search} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6"><Outlet /></main>
      <Footer />
      <BottomNav />
      <div className="h-16 md:hidden" aria-hidden="true" />
      {showModal && (
        <Suspense fallback={null}>
          <AuthModal mode={pathname === "/register" ? "register" : "login"} from={state?.from} onClose={closeAuth} />
        </Suspense>
      )}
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
          <div className="flex items-center gap-1">
            <Notifications align="left" />
            <button className="btn-light lg:hidden" onClick={() => { navigate("/"); logout(); }}>Logout</button>
          </div>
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
