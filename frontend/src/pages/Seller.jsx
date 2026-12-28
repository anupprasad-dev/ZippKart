import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { AddressText, date, DiscountLine, Empty, ErrorText, Image, Items, money, Page, Pager, Status, SuccessMark, useLoad } from "../components/ui.jsx";
import { CouponManager } from "./Coupons.jsx";

const blank = { name: "", price: "", mrp: "", stock: "" };
const MIN_PHOTOS = 6; // must match Product.MIN_IMAGES / MAX_IMAGES in the backend
const MAX_PHOTOS = 10;

function PhotoPicker({ images, cover, visible, onChange }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const room = MAX_PHOTOS - images.length;
  const enough = images.length >= MIN_PHOTOS;

  const add = async (files) => {
    const take = files.slice(0, room);
    setProblem(files.length > room ? `You can have ${MAX_PHOTOS} photos at most, so ${files.length - room} were skipped.` : "");
    setBusy(true);
    const urls = [];
    const failed = [];
    for (const file of take) { // one by one, so the photos stay in the order you picked them
      try {
        const body = new FormData();
        body.append("image", file);
        urls.push((await api("/seller/upload/", { method: "POST", body })).url);
      } catch (e) {
        failed.push(`${file.name}: ${e.message}`);
      }
    }
    setBusy(false);
    if (failed.length) setProblem((p) => [p, ...failed].filter(Boolean).join(" "));
    if (urls.length) onChange([...images, ...urls], cover || urls[0]);
  };

  const remove = (url) => {
    const next = images.filter((u) => u !== url);
    onChange(next, url === cover ? next[0] || "" : cover);
  };

  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">Photos</p>
      <p className={`text-sm ${enough ? "text-green-700" : "text-amber-700"}`}>
        {images.length} of {MIN_PHOTOS} photos added{enough ? "." : visible ? ` · add ${MIN_PHOTOS - images.length} more.` : ". A draft can be saved with fewer, but you need 6 to show it in the shop."}
      </p>
      <p className="text-xs text-slate-500">Tap "Make cover" on the photo you want customers to see first. JPG, PNG or WEBP, up to 5 MB each.</p>
      {images.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {images.map((url, i) => (
            <li key={url} className={`rounded-lg border-2 p-1 ${url === cover ? "border-brand" : "border-slate-200"}`}>
              <div className="relative">
                <img src={url} alt={`Photo ${i + 1}`} className="aspect-square w-full rounded object-cover" />
                {url === cover && <span className="absolute left-1 top-1 rounded bg-brand px-1.5 py-0.5 text-[11px] font-bold text-white">Cover</span>}
              </div>
              <div className="mt-1 flex flex-col items-stretch gap-1">
                {url !== cover && <button type="button" className="btn-light px-2 py-1 text-xs" disabled={busy} onClick={() => onChange(images, url)}>Make cover</button>}
                <button type="button" className="text-xs text-red-600 disabled:opacity-50" disabled={busy} onClick={() => remove(url)}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {room > 0 && (
        <label className={`btn-light cursor-pointer focus-within:outline-2 focus-within:outline-brand ${busy ? "pointer-events-none opacity-60" : ""}`}>
          {images.length ? "+ Add more photos" : "+ Add photos"}
          <input type="file" multiple accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy}
            onChange={(e) => { const files = Array.from(e.target.files); e.target.value = ""; add(files); }} />
        </label>
      )}
      <ErrorText>{problem}</ErrorText>
    </div>
  );
}

function ProductForm({ product, onDone, onCancel }) {
  const categories = useLoad("/seller/categories/").data || [];
  const [form, setForm] = useState(
    product
      ? { ...product, highlights: (product.highlights || []).join("\n"), specs: product.specs || [],
          variants: product.variants.map((v) => ({ ...v, mrp: v.mrp || "" })),
          images: product.images.map((i) => i.url), cover: (product.images.find((i) => i.is_cover) || product.images[0])?.url || "" }
      : { name: "", description: "", highlights: "", specs: [], category: "", is_active: true, images: [], cover: "", variants: [{ ...blank, name: "Default" }] }
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const setVariant = (index, key, value) =>
    set("variants", form.variants.map((v, i) => (i === index ? { ...v, [key]: value } : v)));

  const save = async (e) => {
    e.preventDefault();
    setError("");
    if (form.is_active && form.images.length < MIN_PHOTOS) {
      setError(`Add at least ${MIN_PHOTOS} photos (you have ${form.images.length}), or untick "Visible in shop" to save a draft.`);
      return;
    }
    setBusy(true);
    try {
      const { id, name, description, category, is_active, images, cover } = form;
      const variants = form.variants.map((v) => ({ ...v, mrp: v.mrp === "" ? null : v.mrp }));
      await api(id ? `/seller/products/${id}/` : "/seller/products/", {
        method: id ? "PATCH" : "POST",
        body: { name, description, highlights: form.highlights.split("\n"), specs: form.specs, category, is_active, variants, images, cover },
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
      <label className="block space-y-1">
        <span className="text-sm font-semibold">Key features <span className="font-normal text-slate-500">(one per line, up to 8)</span></span>
        <textarea className="input" rows="4" placeholder={"6.1 inch display\nOne year warranty"} value={form.highlights}
          onChange={(e) => set("highlights", e.target.value.split("\n").slice(0, 8).join("\n"))} />
      </label>
      <div className="space-y-2">
        <p className="text-sm font-semibold">Specifications <span className="font-normal text-slate-500">(for example Material: Cotton)</span></p>
        {form.specs.map((row, i) => (
          <div key={i} className="grid grid-cols-[1fr_2fr_auto] gap-2">
            <input className="input" placeholder="Name" aria-label="Specification name" maxLength="40" value={row.key}
              onChange={(e) => set("specs", form.specs.map((r, x) => (x === i ? { ...r, key: e.target.value } : r)))} />
            <input className="input" placeholder="Value" aria-label="Specification value" maxLength="200" value={row.value}
              onChange={(e) => set("specs", form.specs.map((r, x) => (x === i ? { ...r, value: e.target.value } : r)))} />
            <button type="button" className="btn-light" aria-label="Remove specification" onClick={() => set("specs", form.specs.filter((_, x) => x !== i))}>✕</button>
          </div>
        ))}
        {form.specs.length < 20 && <button type="button" className="btn-light" onClick={() => set("specs", [...form.specs, { key: "", value: "" }])}>+ Add specification</button>}
      </div>
      <PhotoPicker images={form.images} cover={form.cover} visible={form.is_active}
        onChange={(images, cover) => { setError(""); setForm((f) => ({ ...f, images, cover })); }} />
      <p className="text-sm font-semibold">Variants (size / colour / storage) <span className="font-normal text-slate-500">MRP is optional. When it is higher than the price, customers see the discount.</span></p>
      {form.variants.map((v, i) => (
        <div key={v.id || `new-${i}`} className="grid grid-cols-2 gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
          <input className="input col-span-2 sm:col-span-1" placeholder="Name" aria-label="Variant name" required value={v.name} onChange={(e) => setVariant(i, "name", e.target.value)} />
          <input className="input" type="number" min="1" step="0.01" placeholder="Price" aria-label="Selling price" required value={v.price} onChange={(e) => setVariant(i, "price", e.target.value)} />
          <input className="input" type="number" min="1" step="0.01" placeholder="MRP" aria-label="MRP (optional)" value={v.mrp} onChange={(e) => setVariant(i, "mrp", e.target.value)} />
          <input className="input" type="number" min="0" placeholder="Stock" aria-label="Stock" required value={v.stock} onChange={(e) => setVariant(i, "stock", e.target.value)} />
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
        <button className="btn" disabled={busy}>Save</button>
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
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold">{p.name}</p>
              {!p.is_active ? <span className="chip bg-slate-200 text-slate-700">Hidden by you</span>
                : p.images.length < MIN_PHOTOS ? <span className="chip bg-amber-100 text-amber-800">Not live: needs {MIN_PHOTOS} photos ({p.images.length}/{MIN_PHOTOS})</span>
                : <span className="chip bg-green-100 text-green-800">Live</span>}
            </div>
            <p className="text-sm text-slate-500">{p.variants.map((v) => `${v.name}: ${money(v.price)}`).join(" · ")}</p>
            <p className="text-sm">
              {p.variants.map((v) => (
                <span key={v.id} className={`mr-3 ${v.stock === 0 ? "font-semibold text-red-700" : v.stock < 5 ? "font-semibold text-amber-700" : "text-slate-500"}`}>
                  {v.name}: {v.stock === 0 ? "out of stock" : v.stock < 5 ? `only ${v.stock} left` : `${v.stock} in stock`}
                </span>
              ))}
            </p>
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
            <p className="rounded-lg bg-blue-50 p-2 text-sm">
              Zippkart delivery partner <b>{part.delivery_partner_name}</b> will take this order and collect the cash.
              {part.picked_up_at && " They confirmed taking the product."}
              {part.partner_delivered_at && (part.status === "shipped" ? " They confirmed the delivery, please mark it delivered." : " They confirmed the delivery.")}
            </p>
          )}
          {part.waiting_for && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-800">{part.waiting_for}</p>}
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

export function SellerCoupons() {
  return <CouponManager base="/seller/coupons/" title="My coupons"
    intro="A coupon you make works only on your own products. The discount comes from your price, so you earn (and pay commission on) the lower amount. Customers type the code at checkout." />;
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
        A Zippkart delivery partner takes every order from you and collects the cash from the customer, so Zippkart
        pays you the sale amount minus commission. Commission is charged only on delivered orders, after any coupon discount;
        cancelled and returned orders carry none. The admin records every payment here.
      </p>
    </Page>
  );
}

export function SellerShop() {
  const state = useLoad("/seller/profile/");
  const { user } = useAuth();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    const f = e.target;
    setError("");
    setSaved(false);
    try {
      await api("/seller/profile/", { method: "PATCH", body: { shop_name: f.shop_name.value, shop_description: f.shop_description.value, gstin: f.gstin.value } });
      setSaved(true);
      state.reload();
    } catch (err) {
      setError(err.message);
    }
  };
  const d = state.data;
  return (
    <Page title="Shop profile" state={state}>
      {d && (
        <form key={d.shop_name + d.gstin + d.shop_description} onSubmit={save} className="card max-w-xl space-y-4">
          <p className="text-sm text-slate-600">This is what customers see on your public shop page. {user && <Link to={`/shop/${user.id}`} className="font-semibold text-brand underline">View my shop page</Link>}</p>
          <label className="block space-y-1"><span className="text-sm font-semibold">Shop name</span>
            <input className="input" name="shop_name" maxLength="100" defaultValue={d.shop_name} required /></label>
          <label className="block space-y-1"><span className="text-sm font-semibold">About your shop</span>
            <textarea className="input" name="shop_description" rows="4" maxLength="500" defaultValue={d.shop_description} placeholder="What do you sell? Where are you based?" /></label>
          <label className="block space-y-1"><span className="text-sm font-semibold">GSTIN (optional)</span>
            <input className="input uppercase" name="gstin" maxLength="15" defaultValue={d.gstin} placeholder="21ABCDE1234F1Z5" />
            <span className="block text-xs text-slate-500">Printed on your customers' invoices. Leave empty if you are not registered for GST.</span></label>
          <ErrorText>{error}</ErrorText>
          {saved && <p role="status" className="rounded-xl border border-green-200 bg-green-50 px-3.5 py-2.5 text-sm font-semibold text-green-800"><SuccessMark size={18} className="mr-2 inline" />Saved.</p>}
          <button className="btn">Save profile</button>
        </form>
      )}
    </Page>
  );
}

export function SellerQuestions() {
  const [page, setPage] = useState(1);
  const state = useLoad(`/seller/questions/?page=${page}`);
  const [error, setError] = useState("");
  const answer = async (e, q) => {
    e.preventDefault();
    setError("");
    try {
      await api(`/seller/questions/${q.id}/answer/`, { method: "POST", body: { answer: e.target.answer.value } });
      state.reload();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <Page title="Customer questions" state={state}>
      <p className="text-sm text-slate-600">Questions that customers ask on your product pages. Your answer is public, so keep it short and honest.</p>
      <ErrorText>{error}</ErrorText>
      {state.data?.results.length === 0 && <Empty>No questions yet. They will show here when a customer asks.</Empty>}
      {state.data?.results.map((q) => (
        <div key={q.id} className="card space-y-2">
          <p className="text-sm text-slate-500"><Link className="font-semibold text-brand hover:underline" to={`/product/${q.product_id}`}>{q.product_name}</Link> · {q.user_name}</p>
          <p className="font-semibold">{q.text}</p>
          {q.answer ? <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm">{q.answer}</p> : (
            <form onSubmit={(e) => answer(e, q)} className="flex flex-wrap gap-2">
              <input name="answer" className="input min-w-0 flex-1" maxLength="600" placeholder="Write your answer" aria-label={`Answer to: ${q.text}`} required />
              <button className="btn">Answer</button>
            </form>
          )}
        </div>
      ))}
      <Pager data={state.data} page={page} setPage={setPage} />
    </Page>
  );
}
