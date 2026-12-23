import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api } from "../api.js";
import { BoxIcon, CheckIcon } from "../components/icons.jsx";
import { AddressText, date, DiscountLine, Empty, ErrorText, Items, money, Page, Pager, Status, useLoad } from "../components/ui.jsx";

const STEPS = [["placed", "Placed"], ["confirmed", "Confirmed"], ["shipped", "Shipped"], ["delivered", "Delivered"]];
const AFTER = { return_requested: "Return requested", returned: "Returned", return_rejected: "Return rejected" };

// Where one seller's part of the order is, as a line of steps.
export function Tracker({ part, placedAt }) {
  if (part.status === "cancelled") {
    return <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">This order was cancelled.</p>;
  }
  const reached = AFTER[part.status] ? 3 : STEPS.findIndex(([s]) => s === part.status);
  const steps = AFTER[part.status] ? [...STEPS, [part.status, AFTER[part.status]]] : STEPS;
  const note = {
    placed: date(placedAt),
    confirmed: part.delivery_partner_name && `Partner: ${part.delivery_partner_name}`,
    delivered: part.delivered_at && date(part.delivered_at),
  };
  return (
    <ol aria-label="Order progress" className="flex">
      {steps.map(([key, label], i) => {
        const done = i <= reached || (i === 4);
        const now = AFTER[part.status] ? i === 4 : i === reached;
        const bad = key === "return_rejected";
        return (
          <li key={key} aria-current={now ? "step" : undefined} className="relative flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
            {i > 0 && <span aria-hidden="true" className={`absolute right-1/2 top-3 h-0.5 w-full ${done ? (bad ? "bg-red-400" : "bg-brand") : "bg-slate-200"}`} />}
            <span className={`relative grid size-6 place-items-center rounded-full text-xs font-bold ${done ? (bad ? "bg-red-500 text-white" : "bg-brand text-white") : "border-2 border-slate-300 bg-white"} ${now ? "ring-4 ring-brand/20" : ""}`}>
              {done ? <CheckIcon width={14} height={14} strokeWidth={3} /> : null}
            </span>
            <span className={`text-xs sm:text-sm ${done ? "font-bold text-ink" : "text-slate-500"}`}>{label}</span>
            {note[key] && <span className="max-w-full truncate text-[11px] text-slate-500">{note[key]}</span>}
          </li>
        );
      })}
    </ol>
  );
}

function PartActions({ part, onChanged }) {
  const [error, setError] = useState("");
  const [returning, setReturning] = useState(false);
  const [busy, setBusy] = useState(false);

  const call = async (path, body) => {
    setBusy(true);
    setError("");
    try {
      await api(path, { method: "POST", body });
      setReturning(false);
      await onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 space-y-2">
      {part.return_reason && <p className="text-sm text-slate-600">Return reason: {part.return_reason}</p>}
      {part.can_cancel && (
        <button className="btn-light text-red-600" disabled={busy}
          onClick={() => window.confirm("Cancel this order?") && call(`/orders/parts/${part.id}/cancel/`)}>
          Cancel order
        </button>
      )}
      {["delivered", "return_requested", "returned", "return_rejected"].includes(part.status) && part.delivered_at && (
        <Link to={`/orders/${part.id}/invoice`} className="btn-light mr-2 inline-block">View invoice</Link>
      )}
      {part.can_return && !returning && <button className="btn-light" onClick={() => setReturning(true)}>Return items</button>}
      {returning && (
        <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); call(`/orders/parts/${part.id}/return/`, { reason: e.target.reason.value }); }}>
          <input name="reason" className="input" placeholder="Why do you want to return?" maxLength={300} required />
          <button className="btn" disabled={busy}>Send request</button>
          <button type="button" className="btn-light" onClick={() => setReturning(false)}>Back</button>
        </form>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

export function OrderCard({ order, showCustomer, onChanged, partExtra }) {
  return (
    <article className="card space-y-3 p-5">
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">Order #{order.id}</h2>
          <p className="text-sm text-slate-500">{date(order.created_at)}{showCustomer && ` · ${order.customer_email}`}</p>
        </div>
        <p className="font-bold">{money(order.total)} <span className="text-xs font-normal">({order.payment_method})</span>
          {Number(order.discount) > 0 && <span className="block text-right text-xs font-normal text-green-700">Coupon {order.coupon_code} saved {money(order.discount)}</span>}
        </p>
      </div>
      {order.parts.map((part) => (
        <div key={part.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
          <div className="flex justify-between text-sm"><span>Sold by <b>{part.shop_name}</b></span><Status value={part.status} /></div>
          <div className="my-3"><Tracker part={part} placedAt={order.created_at} /></div>
          <Items items={part.items} />
          <DiscountLine value={part.discount} />
          {part.delivery_partner_name && (
            <p className="text-sm text-slate-600">
              {part.partner_delivered_at ? "Delivered by " : part.picked_up_at ? "Picked up from the seller by " : "Delivery partner: "}
              <b>{part.delivery_partner_name}</b>
            </p>
          )}
          {part.refund && (
            <p className={`mt-1 rounded-lg p-2 text-sm ${part.refund.status === "paid" ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-800"}`}>
              {part.refund.status === "paid"
                ? `Refund of ${money(part.refund.amount)} paid on ${date(part.refund.paid_at)}.`
                : `Your refund of ${money(part.refund.amount)} is on its way. Zippkart will pay it back to you.`}
            </p>
          )}
          {partExtra?.(part)}
          {onChanged && <PartActions part={part} onChanged={onChanged} />}
        </div>
      ))}
      <AddressText a={order.shipping_address} />
    </article>
  );
}

export default function Orders() {
  const [page, setPage] = useState(1);
  const state = useLoad(`/orders/?page=${page}`);
  const placed = useLocation().state?.placed;
  return (
    <Page title="My Orders" state={state}>
      {placed && <p className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 font-semibold text-green-800">Order placed. Pay in cash when it arrives.</p>}
      {state.data?.results.length === 0 && <Empty icon={BoxIcon} action={<Link to="/" className="btn">Start shopping</Link>}>No orders yet. Orders you place will show up here with their progress.</Empty>}
      {state.data?.results.map((o) => <OrderCard key={o.id} order={o} onChanged={state.reload} />)}
      <Pager data={state.data} page={page} setPage={setPage} />
    </Page>
  );
}
