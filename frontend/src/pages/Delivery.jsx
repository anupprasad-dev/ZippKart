import { useState } from "react";
import { api } from "../api.js";
import { AddressText, date, Empty, ErrorText, Items, money, Page, Pager, Status, useLoad } from "../components/ui.jsx";

export default function Delivery() {
  const [tab, setTab] = useState("active");
  const [page, setPage] = useState(1);
  const summary = useLoad("/delivery/summary/");
  const state = useLoad(`/delivery/parts/?page=${page}${tab === "done" ? "&done=1" : ""}`);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(0);
  const d = summary.data;

  const act = async (part, step, question) => {
    if (!window.confirm(question)) return;
    setBusy(part.id);
    setError("");
    try {
      await api(`/delivery/parts/${part.id}/${step}/`, { method: "POST" });
    } catch (e) {
      setError(e.message);
    }
    setBusy(0);
    await Promise.all([state.reload(), summary.reload()]);
  };

  const pickup = (p) => act(p, "pickup", `Did you take the product from ${p.shop_name}? The seller can ship it only after you confirm.`);
  const deliver = (p) => act(p, "deliver", `Customer gave you ${money(p.subtotal)} in cash?`);

  const pick = (t) => { setTab(t); setPage(1); };

  return (
    <Page title="My Deliveries" state={state}>
      {d && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[["To deliver", d.active], ["Delivered", d.delivered], ["Cash collected", money(d.collected)], ["Cash with you", money(d.in_hand)]].map(([label, value]) => (
            <div key={label} className={`card ${label === "Cash with you" && Number(d.in_hand) > 0 ? "border-amber-300 bg-amber-50" : ""}`}>
              <p className="text-sm text-slate-500">{label}</p>
              <p className="text-2xl font-extrabold">{value}</p>
            </div>
          ))}
        </div>
      )}
      {d && Number(d.in_hand) > 0 && <p className="text-sm text-slate-600">Hand the cash you hold to Zippkart. The admin will record it.</p>}
      <div className="flex gap-2">
        {[["active", "To deliver"], ["done", "Delivered"]].map(([t, label]) => (
          <button key={t} onClick={() => pick(t)} className={`rounded-full px-4 py-1.5 text-sm font-medium ${tab === t ? "bg-brand text-white" : "bg-white"}`}>{label}</button>
        ))}
      </div>
      <ErrorText>{error}</ErrorText>
      {state.data?.results.length === 0 && <Empty>{tab === "active" ? "Nothing to deliver right now." : "No deliveries yet."}</Empty>}
      {state.data?.results.map((p) => (
        <article key={p.id} className="card space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold">Order #{p.order_id} <span className="text-sm font-normal text-slate-500">{date(p.created_at)}</span></p>
            <Status value={p.status} />
          </div>
          <p className="text-sm text-slate-600">Pick up from <b>{p.shop_name}</b></p>
          <Items items={p.items} />
          <AddressText a={p.shipping_address} />
          <a className="text-sm font-semibold text-brand" href={`tel:${p.shipping_address.phone}`}>Call customer</a>
          <p className="text-lg font-bold">Collect cash: {money(p.subtotal)}</p>
          {p.can_pickup && <button className="btn" disabled={busy === p.id} onClick={() => pickup(p)}>I took the product from the seller</button>}
          {p.status === "confirmed" && p.picked_up_at && <p className="text-sm text-slate-500">Product taken. Waiting for the seller to mark it shipped.</p>}
          {p.can_deliver && <button className="btn" disabled={busy === p.id} onClick={() => deliver(p)}>Delivered, cash collected</button>}
          {p.cash_collected_at && p.status === "shipped" && <p className="text-sm text-slate-500">Waiting for the seller to confirm the delivery.</p>}
        </article>
      ))}
      <Pager data={state.data} page={page} setPage={setPage} />
    </Page>
  );
}
