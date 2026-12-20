import { useState } from "react";
import { Link, NavLink, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth.jsx";

const LINKS = {
  delivery: [["/delivery", "My Deliveries"]],
  customer: [["/wishlist", "Wishlist"], ["/orders", "My Orders"], ["/cart", "Cart"]],
  seller: [["/seller/products", "My Products"], ["/seller/orders", "Orders"], ["/seller/earnings", "Earnings"]],
  admin: [["/admin", "Dashboard"], ["/admin/users", "Users"], ["/admin/categories", "Categories"],
          ["/admin/products", "Products"], ["/admin/delivery", "Delivery"], ["/admin/commission", "Commission"], ["/admin/refunds", "Refunds"], ["/admin/coupons", "Coupons"], ["/admin/reviews", "Reviews"], ["/admin/orders", "Orders"]],
};

export default function Navbar() {
  const { user, logout, cartCount } = useAuth();
  const [params] = useSearchParams();
  const [text, setText] = useState(params.get("search") || "");
  const navigate = useNavigate();

  const search = (e) => {
    e.preventDefault();
    navigate(text.trim() ? `/?search=${encodeURIComponent(text.trim())}` : "/");
  };
  const style = ({ isActive }) => `text-sm font-medium hover:text-accent ${isActive ? "text-accent" : ""}`;

  return (
    <header className="sticky top-0 z-10 bg-brand text-white shadow">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
        <Link to="/" className="text-2xl font-extrabold italic">Zipp<span className="text-accent">kart</span></Link>
        <form onSubmit={search} className="order-last flex w-full sm:order-none sm:w-auto sm:flex-1">
          <input className="input rounded-r-none text-slate-900" placeholder="Search products" value={text}
            onChange={(e) => setText(e.target.value)} aria-label="Search products" />
          <button className="rounded-r-lg bg-accent px-4 text-sm font-semibold text-slate-900">Search</button>
        </form>
        <nav className="ml-auto flex flex-wrap items-center gap-4">
          {user && LINKS[user.role].map(([to, label]) => (
            <NavLink key={to} to={to} end className={style}>
              {label}{to === "/cart" && cartCount > 0 ? ` (${cartCount})` : ""}
            </NavLink>
          ))}
          {user ? (
            <button className="btn-light text-slate-900" onClick={() => { navigate("/"); logout(); }}>Logout</button>
          ) : (
            <Link to="/login" className="btn-light text-slate-900">Login</Link>
          )}
        </nav>
      </div>
    </header>
  );
}
