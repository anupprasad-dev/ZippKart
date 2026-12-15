import { useState } from "react";
import { useLocation } from "react-router-dom";
import { AddressText, date, Empty, Items, money, Page, Pager, Status, useLoad } from "../components/ui.jsx";

export function OrderCard({ order, showCustomer }) {
  return (
    <article className="card space-y-3">
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <h2 className="font-bold">Order #{order.id}</h2>
          <p className="text-sm text-slate-500">{date(order.created_at)}{showCustomer && ` · ${order.customer_email}`}</p>
        </div>
        <p className="font-bold">{money(order.total)} <span className="text-xs font-normal">({order.payment_method})</span></p>
      </div>
      {order.parts.map((part) => (
        <div key={part.id} className="rounded-lg border border-slate-200 p-3">
          <div className="flex justify-between text-sm"><span>Sold by <b>{part.shop_name}</b></span><Status value={part.status} /></div>
          <Items items={part.items} />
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
      {placed && <p className="rounded-lg bg-green-50 p-3 text-green-800">Order placed. Pay in cash when it arrives.</p>}
      {state.data?.results.length === 0 && <Empty>No orders yet.</Empty>}
      {state.data?.results.map((o) => <OrderCard key={o.id} order={o} />)}
      <Pager data={state.data} page={page} setPage={setPage} />
    </Page>
  );
}
