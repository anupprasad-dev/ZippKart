import { useState } from "react";
import { api } from "../api.js";
import { AddressText, date, DiscountLine, Empty, ErrorText, Image, Items, money, Page, Pager, Status, useLoad } from "../components/ui.jsx";

const blank = { name: "", price: "", stock: "" };

function ProductForm({ product, onDone, onCancel }) {
  const categories = useLoad("/seller/categories/").data || [];
  const [form, setForm] = useState(
    product || { name: "", description: "", category: "", image_url: "", is_active: true, variants: [{ ...blank, name: "Default" }] }
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const setVariant = (index, key, value) =>
    set("variants", form.variants.map((v, i) => (i === index ? { ...v, [key]: value } : v)));

  const upload = async (file) => {
    if (!file) return;
    setError("");
    setBusy(true);
    try {
      const body = new FormData();
      body.append("image", file);
      set("image_url", (await api("/seller/upload/", { method: "POST", body })).url);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const save = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const { id, name, description, category, image_url, is_active, variants } = form;
      await api(id ? `/seller/products/${id}/` : "/seller/products/", {
        method: id ? "PATCH" : "POST",
        body: { name, description, category, image_url, is_active, variants },
      });
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="card space-y-3">
      <h2 className="font-bold">{product ? "Edit product" : "New product"}</h2>
      <input className="input" placeholder="Product name" required value={form.name} onChange={(e) => set("name", e.target.value)} />
      <select className="input" required value={form.category} onChange={(e) => set("category", e.target.value)}>
        <option value="">Choose category</option>
        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      {form.category && (
        <p className="text-sm text-slate-600">
          Zippkart commission for this category: <b>{Number(categories.find((c) => String(c.id) === String(form.category))?.commission_percent ?? 0)}%</b> of the selling price, charged only on delivered orders.
        </p>
      )}
      <textarea className="input" rows="3" placeholder="Description" value={form.description} onChange={(e) => set("description", e.target.value)} />
      <div className="flex items-center gap-3">
        <Image src={form.image_url} alt="Preview" className="size-20 rounded-lg" />
        <input type="file" accept="image/png,image/jpeg,image/webp" className="text-sm" onChange={(e) => upload(e.target.files[0])} />
      </div>
      <p className="text-sm font-semibold">Variants (size / colour / storage)</p>
      {form.variants.map((v, i) => (
        <div key={v.id || `new-${i}`} className="grid grid-cols-[2fr_1fr_1fr_auto] gap-2">
          <input className="input" placeholder="Name" required value={v.name} onChange={(e) => setVariant(i, "name", e.target.value)} />
          <input className="input" type="number" min="1" step="0.01" placeholder="Price" required value={v.price} onChange={(e) => setVariant(i, "price", e.target.value)} />
          <input className="input" type="number" min="0" placeholder="Stock" required value={v.stock} onChange={(e) => setVariant(i, "stock", e.target.value)} />
          <button type="button" className="btn-light" aria-label="Remove variant" disabled={form.variants.length === 1}
            onClick={() => set("variants", form.variants.filter((_, x) => x !== i))}>✕</button>
        </div>
      ))}
      <button type="button" className="btn-light" onClick={() => set("variants", [...form.variants, { ...blank }])}>+ Add variant</button>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={form.is_active} onChange={(e) => set("is_active", e.target.checked)} /> Visible in shop
      </label>
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <button className="btn" disabled={busy}>{busy ? "Please wait..." : "Save"}</button>
        <button type="button" className="btn-light" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export function SellerProducts() {
  const [page, setPage] = useState(1);
  const state = useLoad(`/seller/products/?page=${page}`);
  const [editing, setEditing] = useState(undefined); // undefined = closed, null = new

  if (editing !== undefined)
    return <ProductForm product={editing} onCancel={() => setEditing(undefined)}
      onDone={() => { setEditing(undefined); state.reload(); }} />;

  return (
    <Page title="My Products" state={state} actions={<button className="btn" onClick={() => setEditing(null)}>+ Add product</button>}>
      {state.data?.results.length === 0 && <Empty>You have no products yet.</Empty>}
      {state.data?.results.map((p) => (
        <div key={p.id} className="card flex items-center gap-3">
          <Image src={p.image_url} alt={p.name} className="size-16 rounded-lg" />
          <div className="flex-1">
            <p className="font-semibold">{p.name} {!p.is_active && <span className="text-xs text-red-600">(hidden)</span>}</p>
            <p className="text-sm text-slate-500">{p.variants.map((v) => `${v.name}: ${money(v.price)} (${v.stock})`).join(" · ")}</p>
          </div>
          <button className="btn-light" onClick={() => setEditing(p)}>Edit</button>
        </div>
      ))}
      <Pager data={state.data} page={page} setPage={setPage} />
    </Page>
  );
}

const ACTION = { confirmed: "Confirm", shipped: "Mark shipped", delivered: "Mark delivered", cancelled: "Cancel",
  returned: "Accept return", return_rejected: "Reject return" };
const DANGER = ["cancelled", "return_rejected"];

export function SellerOrders() {
  const [page, setPage] = useState(1);
  const state = useLoad(`/seller/orders/?page=${page}`);
  const [error, setError] = useState("");

  const move = async (part, status) => {
    if (DANGER.includes(status) && !window.confirm(`${ACTION[status]}?`)) return;
    setError("");
    try {
      await api(`/seller/orders/${part.id}/status/`, { method: "POST", body: { status } });
    } catch (e) {
      setError(e.message);
    }
    state.reload();
  };

  return (
    <Page title="Orders received" state={state}>
      <ErrorText>{error}</ErrorText>
      {state.data?.results.length === 0 && <Empty>No orders yet.</Empty>}
      {state.data?.results.map((part) => (
        <article key={part.id} className="card space-y-2">
          <div className="flex justify-between">
            <p className="font-bold">Order #{part.order_id} <span className="text-sm font-normal text-slate-500">{date(part.created_at)}</span></p>
            <Status value={part.status} />
          </div>
          <Items items={part.items} />
          <DiscountLine value={part.discount} label="Coupon discount (customer pays less)" />
          {part.delivery_partner_name && (
            <p className="rounded-lg bg-blue-50 p-2 text-sm">Zippkart delivery partner <b>{part.delivery_partner_name}</b> will deliver this order and collect the cash. Mark it shipped when you hand it over.</p>
          )}
          {part.return_reason && <p className="rounded-lg bg-orange-50 p-2 text-sm">Customer return reason: {part.return_reason}</p>}
          <p className="text-right font-bold">Collect (COD): {money(part.subtotal)}</p>
          <p className="text-right text-xs text-slate-500">Zippkart commission on this order: {money(part.commission)}</p>
          <AddressText a={part.shipping_address} />
          <div className="flex gap-2">
            {part.next_statuses.map((s) => (
              <button key={s} className={DANGER.includes(s) ? "btn-light text-red-600" : "btn"} onClick={() => move(part, s)}>{ACTION[s]}</button>
            ))}
          </div>
        </article>
      ))}
      <Pager data={state.data} page={page} setPage={setPage} />
    </Page>
  );
}

export function SellerEarnings() {
  const state = useLoad("/seller/earnings/");
  const d = state.data;
  const due = d ? Number(d.due) : 0;
  const tiles = d && [
    ["Delivered sales", money(d.sales), "Orders delivered to customers"],
    ["Commission", money(d.commission), "Zippkart's share of those sales"],
    ["Your earnings", money(d.sales - d.commission), "Sales minus commission"],
    ["Cash Zippkart collected for you", money(d.partner_cash), "Delivered by Zippkart partners"],
    ["You paid Zippkart", money(d.paid), "Recorded by admin"],
    ["Zippkart paid you", money(d.payouts), "Recorded by admin"],
    [due < 0 ? "Zippkart owes you" : "You owe Zippkart", money(Math.abs(due)), due < 0 ? "Payout waiting for you" : "Commission still to be paid"],
    ["Orders in progress", money(d.pending_sales), "Not delivered yet, no commission yet"],
  ];
  return (
    <Page title="Earnings" state={state}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {tiles?.map(([label, value, hint]) => (
          <div key={label} className={`card ${label === "You owe Zippkart" ? "border-amber-300 bg-amber-50" : ""}`}>
            <p className="text-sm text-slate-500">{label}</p>
            <p className="text-2xl font-extrabold">{value}</p>
            <p className="text-xs text-slate-500">{hint}</p>
          </div>
        ))}
      </div>
      <p className="card text-sm text-slate-600">
        When you deliver yourself, the customer pays you cash and you owe Zippkart the commission. When a Zippkart delivery partner delivers,
        Zippkart collects the cash and pays you the sale amount minus commission. Commission is charged only on delivered orders, after any coupon discount;
        cancelled and returned orders carry none. The admin records every payment here.
      </p>
    </Page>
  );
}
