import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { HeartIcon } from "./icons.jsx";

// Stock is shown only when it is running low. At LOW_STOCK or more we say nothing; at 0 we say "Out of stock".
export const LOW_STOCK = 5;

export function StockNote({ stock, className = "text-xs" }) {
  if (stock === 0) return <p className={`${className} font-semibold text-red-600`}>Out of stock</p>;
  if (stock < LOW_STOCK) return <p className={`${className} font-semibold text-orange-700`}>Only {stock} left</p>;
  return null;
}

export const money = (n) => "₹" + Number(n).toLocaleString("en-IN", { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });
export const date = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export function useLoad(path) {
  const [state, setState] = useState({ data: null, error: "" });
  const load = useCallback(
    () =>
      api(path)
        .then((data) => setState({ data, error: "" }))
        .catch((e) => setState({ data: null, error: e.message })),
    [path]
  );
  useEffect(() => {
    setState({ data: null, error: "" });
    load();
  }, [load]);
  return { ...state, reload: load };
}

export const ErrorText = ({ children }) =>
  children ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">{children}</p> : null;

export const Empty = ({ children }) => (
  <p className="rounded-2xl border border-dashed border-slate-300 bg-white/60 px-4 py-12 text-center text-slate-500">{children}</p>
);

export function Page({ title, state, children, actions }) {
  return (
    <section className="space-y-4">
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
          {actions}
        </div>
      )}
      {state?.error ? <ErrorText>{state.error}</ErrorText> : state && !state.data ? <p className="text-slate-500">Loading...</p> : children}
    </section>
  );
}

export function Pager({ data, page, setPage }) {
  if (!data?.next && !data?.previous) return null;
  return (
    <div className="flex items-center justify-center gap-3 pt-2">
      <button className="btn-light" disabled={!data.previous} onClick={() => setPage(page - 1)}>Previous</button>
      <span className="text-sm">Page {page}</span>
      <button className="btn-light" disabled={!data.next} onClick={() => setPage(page + 1)}>Next</button>
    </div>
  );
}

export function Image({ src, alt, className = "" }) {
  return src ? (
    <img src={src} alt={alt} className={`object-contain ${className}`} />
  ) : (
    <div className={`grid place-items-center bg-slate-100 text-xs text-slate-400 ${className}`}>No photo</div>
  );
}

const COLORS = {
  placed: "bg-amber-100 text-amber-800",
  confirmed: "bg-blue-100 text-blue-800",
  shipped: "bg-violet-100 text-violet-800",
  delivered: "bg-green-100 text-green-800",
  cancelled: "bg-red-100 text-red-800",
  return_requested: "bg-orange-100 text-orange-800",
  returned: "bg-slate-200 text-slate-800",
  return_rejected: "bg-red-100 text-red-800",
};

export const Status = ({ value }) => (
  <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${COLORS[value]}`}>{value.replace("_", " ")}</span>
);

export function Items({ items }) {
  return (
    <ul className="divide-y divide-slate-100 text-sm">
      {items.map((i) => (
        <li key={i.id} className="flex justify-between gap-3 py-2">
          <span>{i.product_name} <span className="text-slate-500">({i.variant_name}) × {i.quantity}</span></span>
          <span className="font-medium">{money(i.price * i.quantity)}</span>
        </li>
      ))}
    </ul>
  );
}

export const AddressText = ({ a }) => (
  <p className="text-sm text-slate-600">
    <b>{a.full_name}</b>, {a.phone}<br />
    {a.line}, {a.city}, {a.state} - {a.pincode}
  </p>
);

export function Stars({ value, count }) {
  if (!count) return <span className="text-xs text-slate-400">No reviews yet</span>;
  return (
    <span className="inline-flex items-center gap-1 text-xs" aria-label={`${value} out of 5 stars, ${count} reviews`}>
      <span className="rounded-md bg-leaf px-1.5 py-0.5 font-bold text-white">{value} ★</span>
      <span className="text-slate-500">({count})</span>
    </span>
  );
}

export function Heart({ on, onClick }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} aria-label={on ? "Remove from wishlist" : "Add to wishlist"}
      className={`grid size-9 place-items-center rounded-full border border-slate-200 bg-white/95 ${on ? "text-red-600" : "text-slate-400 hover:text-red-500"}`}>
      <HeartIcon width={18} height={18} fill={on ? "currentColor" : "none"} />
    </button>
  );
}

export const DiscountLine = ({ value, label = "Coupon discount" }) =>
  Number(value) > 0 ? (
    <p className="flex justify-between text-sm font-medium text-green-700"><span>{label}</span><span>− {money(value)}</span></p>
  ) : null;

export const priceFrom = (p) => (p.variants.length ? money(Math.min(...p.variants.map((v) => Number(v.price)))) : "Unavailable");

// One product tile for the shop, the wishlist and the home page. The price sits on a marigold tag.
export function ProductCard({ p, heart }) {
  const stock = p.variants.reduce((n, v) => n + v.stock, 0);
  return (
    <article className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white transition-colors hover:border-brand/50">
      {heart && <div className="absolute right-3 top-3 z-[1]">{heart}</div>}
      <Link to={`/product/${p.id}`} className="block focus-visible:outline-offset-[-3px]">
        <div className="aspect-[4/5] bg-slate-50 p-3">
          <Image src={p.image_url} alt={p.name} className="size-full" />
        </div>
        <div className="space-y-1 p-3.5">
          <h2 className="line-clamp-2 min-h-[2.5rem] text-[15px] font-semibold leading-tight">{p.name}</h2>
          <p className="truncate text-xs text-slate-500">by {p.shop_name}</p>
          <Stars value={p.avg_rating} count={p.review_count} />
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="rounded-md rounded-tr-xl bg-accent px-2.5 py-1 font-display text-base font-extrabold">{priceFrom(p)}</span>
            <StockNote stock={stock} />
          </div>
        </div>
      </Link>
    </article>
  );
}
