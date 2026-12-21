import { useState } from "react";
import { useLocation } from "react-router-dom";
import { api } from "../api.js";
import { AddressText, date, DiscountLine, Empty, ErrorText, Items, money, Page, Pager, Status, useLoad } from "../components/ui.jsx";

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
          <Items items={part.items} />
          <DiscountLine value={part.discount} />
          {part.delivery_partner_name && (
            <p className="text-sm text-slate-600">Delivery by <b>{part.delivery_partner_name}</b>
              {part.partner_delivered_at ? " (handed to you)" : part.picked_up_at ? " (picked up from the seller)" : ""}</p>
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
      {state.data?.results.length === 0 && <Empty>No orders yet. Your orders will show up here.</Empty>}
      {state.data?.results.map((o) => <OrderCard key={o.id} order={o} onChanged={state.reload} />)}
      <Pager data={state.data} page={page} setPage={setPage} />
    </Page>
  );
}
