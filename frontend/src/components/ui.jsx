import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, peek } from "../api.js";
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

// Price that rolls like an odometer when its value changes instead of jumping.
// Each digit sits in a column of 0-9 that slides; the first paint is static.
export function Money({ value, className = "" }) {
  const text = money(value);
  const [ready, setReady] = useState(false);
  useEffect(() => { const t = requestAnimationFrame(() => setReady(true)); return () => cancelAnimationFrame(t); }, []);
  const chars = [...text];
  return (
    <span className={`zk-money ${className}`} aria-label={text} role="text">
      {chars.map((ch, i) => {
        const fromRight = chars.length - i; // keep columns tied to place value so digits roll in place
        return /\d/.test(ch) ? (
          <span key={fromRight} className="zk-digit" aria-hidden="true">
            <span className="zk-col" style={{ transform: `translateY(${-Number(ch) * 1.2}em)`, transitionDuration: ready ? "0.7s" : "0s" }}>
              {"0123456789".split("").map((d) => <i key={d}>{d}</i>)}
            </span>
          </span>
        ) : <span key={"c" + fromRight} className="zk-sym" aria-hidden="true">{ch}</span>;
      })}
    </span>
  );
}

// A circle that draws itself, then a tick inside it. Use for anything that just succeeded.
export function SuccessMark({ size = 20, className = "" }) {
  return (
    <svg className={`zk-success ${className}`} width={size} height={size} viewBox="0 0 52 52" fill="none" aria-hidden="true">
      <circle className="zk-success-circle" cx="26" cy="26" r="23" />
      <path className="zk-success-tick" d="M15 27.5l7.5 7.5L37.5 19" />
    </svg>
  );
}


export function useLoad(path) {
  const [state, setState] = useState(() => ({ data: peek(path), error: "" }));
  const load = useCallback(
    () =>
      api(path)
        .then((data) => setState({ data, error: "" }))
        // if we already show saved data, a failed refresh should not wipe the page
        .catch((e) => setState((old) => (old.data ? old : { data: null, error: e.message }))),
    [path]
  );
  useEffect(() => {
    setState({ data: peek(path), error: "" });
    load();
  }, [load, path]);
  // a new notification means something changed (an order moved, a question was answered): refresh quietly
  useEffect(() => {
    const again = () => load();
    window.addEventListener("zk:notify", again);
    return () => window.removeEventListener("zk:notify", again);
  }, [load]);
  return { ...state, reload: load };
}

export const ErrorText = ({ children }) =>
  children ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">{children}</p> : null;

// An empty screen explains itself and says what to do next. `action` is a link or button.
export const Empty = ({ children, icon: Icon, action }) => (
  <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white/60 px-4 py-12 text-center text-slate-500">
    {Icon && <span className="grid size-12 place-items-center rounded-full bg-brand-soft text-brand"><Icon width={24} height={24} /></span>}
    <p className="max-w-md">{children}</p>
    {action}
  </div>
);

// Grey shapes shown while data loads. Pulses only when the person has not asked for less motion.
export const Bar = ({ className = "" }) => <div className={`rounded-md bg-slate-200 motion-safe:animate-pulse ${className}`} />;

export function ListSkeleton({ rows = 3 }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="card space-y-3">
          <Bar className="h-4 w-1/3" />
          <Bar className="h-3 w-2/3" />
          <Bar className="h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}

export function GridSkeleton({ count = 8 }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4" role="status" aria-label="Loading products">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <Bar className="aspect-[4/5] rounded-none" />
          <div className="space-y-2 p-3.5"><Bar className="h-4 w-4/5" /><Bar className="h-3 w-1/2" /><Bar className="h-6 w-1/3" /></div>
        </div>
      ))}
    </div>
  );
}

export function Page({ title, state, children, actions, skeleton }) {
  return (
    <section className="space-y-4">
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
          {actions}
        </div>
      )}
      {state?.error ? <ErrorText>{state.error}</ErrorText> : state && !state.data ? (skeleton || <ListSkeleton />) : children}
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
  const [burst, setBurst] = useState(0);
  const was = useRef(on);
  useEffect(() => {
    if (on && !was.current) setBurst((n) => n + 1); // only when it turns red, not on first load
    was.current = on;
  }, [on]);
  return (
    <button type="button" onClick={onClick} aria-pressed={on} aria-label={on ? "Remove from wishlist" : "Add to wishlist"}
      className={`relative grid size-9 place-items-center rounded-full border border-slate-200 bg-white/95 transition-colors ${on ? "text-red-500" : "text-slate-400 hover:text-red-500"}`}>
      {burst > 0 && on && (
        <span key={burst} aria-hidden="true" className="zk-burst">
          <i className="zk-ripple" />
          {Array.from({ length: 8 }, (_, i) => <b key={i} style={{ "--a": `${i * 45}deg` }} />)}
        </span>
      )}
      <HeartIcon key={on ? `on${burst}` : "off"} width={18} height={18} fill={on ? "currentColor" : "none"} className={on && burst > 0 ? "zk-heart-pop" : ""} />
    </button>
  );
}

export const DiscountLine = ({ value, label = "Coupon discount" }) =>
  Number(value) > 0 ? (
    <p className="flex justify-between text-sm font-medium text-green-700"><span>{label}</span><span>− {money(value)}</span></p>
  ) : null;

// The cheapest option with its printed price, so a card can show "₹799 ₹999 20% off".
export function bestDeal(p) {
  const v = [...p.variants].sort((a, b) => Number(a.price) - Number(b.price))[0];
  return v && v.discount_percent > 0 ? { mrp: v.mrp, percent: v.discount_percent } : null;
}

export const priceFrom = (p) => (p.variants.length ? money(Math.min(...p.variants.map((v) => Number(v.price)))) : "Unavailable");

// One product tile, used on the home page, shop page and wishlist.
// The photo leads; the price sits on it as a black tag so it is the first thing you read.
export function ProductCard({ p, heart }) {
  const stock = p.variants.reduce((n, v) => n + v.stock, 0);
  const deal = bestDeal(p);
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-lg border border-slate-200 bg-white transition duration-200 hover:z-[1] hover:shadow-[0_6px_20px_-8px_rgba(0,0,0,0.35)]">
      {heart && <div className="absolute right-2 top-2 z-[1] scale-90">{heart}</div>}
      <Link to={`/product/${p.id}`} className="block p-2 pb-0 focus-visible:outline-offset-[-3px]">
        <div className="aspect-square overflow-hidden rounded-md bg-slate-50">
          <Image src={p.image_url} alt={p.name} className="size-full object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transform-none" />
        </div>
      </Link>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <Link to={`/product/${p.id}`} className="flex flex-1 flex-col gap-1">
          <h2 className="line-clamp-2 min-h-[2.5rem] text-sm leading-5 text-slate-800 group-hover:text-brand">{p.name}</h2>
          {p.review_count > 0 && (
            <p className="flex items-center gap-1.5 text-xs" aria-label={`${p.avg_rating} out of 5 stars, ${p.review_count} reviews`}>
              <span className="inline-flex items-center gap-0.5 rounded bg-leaf px-1.5 py-0.5 font-medium text-white">{p.avg_rating} ★</span>
              <span className="text-slate-500">({p.review_count})</span>
            </p>
          )}
          <p className="flex flex-wrap items-baseline gap-x-2">
            <b className="text-base font-medium">{priceFrom(p)}</b>
            {deal && <s className="text-xs text-slate-500">{money(deal.mrp)}</s>}
            {deal && deal.percent >= 5 && <span className="text-xs font-medium text-leaf">{deal.percent}% off</span>}
          </p>
          <p className="text-xs text-slate-500">Free delivery</p>
          <StockNote stock={stock} />
        </Link>
        <p className="truncate text-[11px] text-slate-500">by <Link to={`/shop/${p.seller_id}`} className="font-medium hover:text-brand hover:underline">{p.shop_name}</Link></p>
      </div>
    </article>
  );
}
