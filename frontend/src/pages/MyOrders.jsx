import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api } from "../api.js";
import { BoxIcon, ChevronIcon } from "../components/icons.jsx";
import { AddressText, date, Empty, ErrorText, Image, ListSkeleton, money, Status, SuccessMark, useLoad } from "../components/ui.jsx";
import { SITE } from "../lib/site.js";
import { useTitle } from "../lib/site.js";
import { AccountShell } from "./Account.jsx";
import { PartActions, Tracker, UpdatesDialog } from "./Orders.jsx";

const GROUPS = [
  ["On the way", ["placed", "confirmed", "shipped"]],
  ["Delivered", ["delivered"]],
  ["Cancelled", ["cancelled"]],
  ["Returned", ["return_requested", "returned", "return_rejected"]],
];
const DAY = 24 * 60 * 60 * 1000;
const day = (d) => new Date(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
const when = (part, status, fallback) => part.history?.findLast?.((h) => h.status === status)?.at || fallback;

// Two lines per row: what happened (with a coloured dot) and a short sentence about it.
function statusLines(part, order) {
  const at = (status) => when(part, status, order.created_at);
  switch (part.status) {
    case "delivered": return ["bg-leaf", `Delivered on ${day(part.delivered_at || at("delivered"))}`, "Your item has been delivered"];
    case "cancelled": return ["bg-red-500", `Cancelled on ${day(at("cancelled"))}`, "This order was cancelled"];
    case "returned": return ["bg-slate-500", `Returned on ${day(at("returned"))}`, "Your return was accepted"];
    case "return_requested": return ["bg-orange-500", "Return requested", "Waiting for the seller to accept"];
    case "return_rejected": return ["bg-red-500", "Return rejected", "The seller did not accept your return"];
    default: {
      const expected = new Date(order.created_at); expected.setDate(expected.getDate() + SITE.deliveryDays[1]);
      const line = { placed: "Order placed", confirmed: "Order confirmed", shipped: "Shipped" }[part.status];
      return ["bg-amber-500", line, `Expected by ${day(expected)}`];
    }
  }
}

// Every order of the customer, loaded page after page, so the filters can work on all of them.
function useAllOrders() {
  const [state, setState] = useState({ orders: null, error: "" });
  const load = async () => {
    try {
      let orders = [], page = 1, next = true;
      while (next && page <= 25) {
        const res = await api(`/orders/?page=${page}`);
        orders = orders.concat(res.results);
        next = res.next; page += 1;
      }
      setState({ orders, error: "" });
    } catch (e) { setState((old) => ({ orders: old.orders, error: e.message })); }
  };
  useEffect(() => { load(); }, []);
  return { ...state, reload: load };
}

function Row({ order, part }) {
  const navigate = useNavigate();
  const [dot, line, sub] = statusLines(part, order);
  const first = part.items[0];
  const more = part.items.length - 1;
  return (
    <li>
      <Link to={`/orders/${part.id}`} className="group flex items-start gap-4 p-4 hover:bg-slate-50 sm:items-center">
        <Image src={first?.image_url} alt="" className="size-16 shrink-0 rounded-lg border border-slate-100 bg-white sm:size-20" />
        <div className="grid min-w-0 flex-1 gap-1 sm:grid-cols-[1fr_5rem_1.1fr] sm:items-center sm:gap-4">
          <div className="min-w-0">
            <p className="truncate font-semibold group-hover:text-brand" title={first?.product_name}>{first?.product_name}</p>
            {more > 0 && <p className="text-sm text-slate-500">and {more} more</p>}
            {first?.variant_name && <p className="truncate text-sm text-slate-500">{first.variant_name}{first.quantity > 1 && ` · Qty ${first.quantity}`}</p>}
            <p className="text-xs text-slate-400">Order #{order.id}</p>
          </div>
          <p className="font-semibold">{money(part.subtotal)}</p>
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-bold"><span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${dot}`} />{line}</p>
            <p className="text-sm text-slate-500">{sub}</p>
            {part.status === "delivered" && first?.product_id && (
              <span role="link" tabIndex={0} className="mt-1 inline-block text-sm font-bold text-brand hover:underline"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); navigate(`/product/${first.product_id}`); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); navigate(`/product/${first.product_id}`); } }}>
                Rate and review product
              </span>
            )}
          </div>
        </div>
        <ChevronIcon className="mt-5 shrink-0 text-slate-300 group-hover:text-brand sm:mt-0" />
      </Link>
    </li>
  );
}

export default function MyOrders() {
  useTitle("My Orders");
  const { orders, error } = useAllOrders();
  const placed = useLocation().state?.placed;
  const [groups, setGroups] = useState([]); // chosen status groups
  const [time, setTime] = useState("all");
  const [q, setQ] = useState("");
  const year = new Date().getFullYear();

  const rows = useMemo(() => {
    const all = (orders || []).flatMap((o) => o.parts.map((p) => ({ order: o, part: p })));
    const text = q.trim().toLowerCase();
    return all.filter(({ order, part }) => {
      if (groups.length && !groups.some((g) => GROUPS[g][1].includes(part.status))) return false;
      const t = new Date(order.created_at);
      if (time === "30" && Date.now() - t > 30 * DAY) return false;
      if (/^\d{4}$/.test(time) && t.getFullYear() !== Number(time)) return false;
      if (time === "older" && t.getFullYear() >= year - 1) return false;
      if (text && !(part.items.some((i) => i.product_name.toLowerCase().includes(text)) || part.shop_name.toLowerCase().includes(text) || String(order.id) === text.replace("#", ""))) return false;
      return true;
    });
  }, [orders, groups, time, q, year]);

  const toggle = (i) => setGroups((g) => (g.includes(i) ? g.filter((x) => x !== i) : [...g, i]));
  const filtering = groups.length || time !== "all" || q;

  return (
    <AccountShell>
      <section className="space-y-4">
        <h1 className="text-2xl font-bold sm:text-3xl">My Orders</h1>
        {placed && <p role="status" className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 font-semibold text-green-800"><SuccessMark size={18} className="mr-2 inline" />Order placed. Pay in cash when it arrives.</p>}
        <div className="card space-y-3">
          <form role="search" className="flex gap-2" onSubmit={(e) => e.preventDefault()}>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your orders by product, shop or order number" aria-label="Search orders" className="input" />
          </form>
          <div className="flex flex-wrap items-center gap-2">
            {GROUPS.map(([name], i) => <button key={name} type="button" className="chip" aria-pressed={groups.includes(i)} onClick={() => toggle(i)}>{name}</button>)}
            <select value={time} onChange={(e) => setTime(e.target.value)} aria-label="Order time" className="input ml-auto w-auto py-1.5">
              <option value="all">Any time</option>
              <option value="30">Last 30 days</option>
              <option value={String(year)}>{year}</option>
              <option value={String(year - 1)}>{year - 1}</option>
              <option value="older">Older</option>
            </select>
            {filtering ? <button type="button" className="text-sm font-bold text-brand hover:underline" onClick={() => { setGroups([]); setTime("all"); setQ(""); }}>Clear filters</button> : null}
          </div>
        </div>
        {error && !orders && <ErrorText>{error}</ErrorText>}
        {!orders && !error && <ListSkeleton />}
        {orders && rows.length === 0 && (
          orders.length === 0
            ? <Empty icon={BoxIcon} action={<Link to="/" className="btn">Start shopping</Link>}>No orders yet. Orders you place will show up here with their progress.</Empty>
            : <Empty icon={BoxIcon}>No orders match these filters.</Empty>
        )}
        {rows.length > 0 && (
          <ul className="card divide-y divide-slate-100 overflow-hidden p-0">
            {rows.map(({ order, part }) => <Row key={part.id} order={order} part={part} />)}
          </ul>
        )}
        {orders && rows.length > 0 && <p className="text-center text-sm text-slate-400">No more results to display</p>}
      </section>
    </AccountShell>
  );
}

// ---------- one order ----------
export function OrderDetails() {
  const { partId } = useParams();
  const navigate = useNavigate();
  const state = useLoad(`/orders/parts/${partId}/`);
  const [updates, setUpdates] = useState(false);
  useTitle("Order details");

  const content = () => {
    if (state.error) return <div className="space-y-3"><ErrorText>{state.error}</ErrorText><Link to="/orders" className="btn-light inline-block">Back to my orders</Link></div>;
    if (!state.data) return <ListSkeleton />;
    const { order, part } = state.data;
    const [dot, line, sub] = statusLines(part, order);
    const itemsTotal = part.items.reduce((s, i) => s + Number(i.price) * i.quantity, 0);
    const refresh = async () => { await state.reload(); };
    return (
      <div className="space-y-4">
        <nav aria-label="Breadcrumb" className="text-sm text-slate-500">
          <Link to="/account" className="hover:text-brand">My Account</Link> <span aria-hidden="true">›</span> <Link to="/orders" className="hover:text-brand">My Orders</Link> <span aria-hidden="true">›</span> <span className="font-semibold text-slate-700">Order #{order.id}</span>
        </nav>
        <div className="card space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><h1 className="text-xl font-bold">Order #{order.id}</h1><p className="text-sm text-slate-500">Placed on {date(order.created_at)}{order.parts_count > 1 && ` · one of ${order.parts_count} parcels in this order`}</p></div>
            <Status value={part.status} />
          </div>
          <ul className="divide-y divide-slate-100">
            {part.items.map((i) => (
              <li key={i.id} className="flex gap-4 py-3 first:pt-0 last:pb-0">
                <Image src={i.image_url} alt="" className="size-20 shrink-0 rounded-lg border border-slate-100 bg-white" />
                <div className="min-w-0 flex-1">
                  {i.product_id ? <Link to={`/product/${i.product_id}`} title={i.product_name} className="line-clamp-2 font-semibold hover:text-brand">{i.product_name}</Link> : <p className="line-clamp-2 font-semibold">{i.product_name}</p>}
                  <p className="text-sm text-slate-500">{i.variant_name}{i.quantity > 1 && ` · Qty ${i.quantity}`}</p>
                  <p className="text-sm text-slate-500">Seller: <b>{part.shop_name}</b></p>
                </div>
                <p className="font-semibold">{money(Number(i.price) * i.quantity)}</p>
              </li>
            ))}
          </ul>
          {part.status === "delivered" && part.items[0]?.product_id && <Link to={`/product/${part.items[0].product_id}`} className="btn-light inline-block">Rate and review product</Link>}
        </div>

        <div className="card space-y-3">
          <p className="flex items-center gap-2 font-bold"><span aria-hidden="true" className={`size-2.5 rounded-full ${dot}`} />{line}<span className="font-normal text-slate-500">· {sub}</span></p>
          <Tracker part={part} placedAt={order.created_at} />
          {part.history && <button className="text-sm font-bold text-brand hover:underline" onClick={() => setUpdates(true)}>See all updates</button>}
          {part.delivery_partner_name && (
            <p className="text-sm text-slate-600">{part.partner_delivered_at ? "Delivered by " : part.picked_up_at ? "Picked up from the seller by " : "Delivery partner: "}<b>{part.delivery_partner_name}</b></p>
          )}
          {part.refund && (
            <p className={`rounded-lg p-2.5 text-sm ${part.refund.status === "paid" ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-800"}`}>
              {part.refund.status === "paid" ? `Refund of ${money(part.refund.amount)} paid on ${date(part.refund.paid_at)}.` : `Your refund of ${money(part.refund.amount)} is on its way. Zippkart will pay it back to you.`}
            </p>
          )}
          <PartActions part={part} onChanged={refresh} />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="card space-y-1 text-sm">
            <h2 className="mb-1 text-lg font-bold">Delivery address</h2>
            <AddressText a={order.shipping_address} />
          </div>
          <div className="card space-y-2 text-sm">
            <h2 className="mb-1 text-lg font-bold">Price details</h2>
            <div className="flex justify-between"><span>Price ({part.items.length} {part.items.length === 1 ? "item" : "items"})</span><span>{money(itemsTotal)}</span></div>
            {Number(part.discount) > 0 && <div className="flex justify-between text-leaf"><span>Coupon discount{order.coupon_code && ` (${order.coupon_code})`}</span><span>− {money(part.discount)}</span></div>}
            <div className="flex justify-between"><span>Delivery</span><span className="text-leaf">Free</span></div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold"><span>Total</span><span>{money(part.subtotal)}</span></div>
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-600">Payment: cash on delivery</p>
          </div>
        </div>
        {updates && <UpdatesDialog part={part} placedAt={order.created_at} onClose={() => setUpdates(false)} />}
      </div>
    );
  };
  return <AccountShell>{content()}</AccountShell>;
}
