import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { SITE } from "../lib/site.js";
import { useAuth } from "../auth.jsx";
import { Steps } from "../components/Steps.jsx";
import { AddressText, Empty, ErrorText, Image, Money, money, Page, SuccessMark, useLoad } from "../components/ui.jsx";

const FIELDS = [["full_name", "Full name"], ["phone", "Mobile number"], ["line", "House no, street, area"],
                ["city", "City"], ["state", "State"], ["pincode", "Pincode"]];

// Shown right after an order is placed: a drawn tick with a burst of confetti, then what was ordered,
// what to pay, when it should arrive and where it is going.
function OrderPlaced({ order }) {
  const items = order.parts.flatMap((p) => p.items);
  const [from, to] = SITE.deliveryDays;
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }); };
  const a = order.shipping_address || {};
  const firstPart = order.parts[0]?.id;
  return (
    <div className="zk-success-screen fixed inset-0 z-[60] overflow-y-auto bg-gradient-to-b from-brand-soft to-white" role="status">
      <div className="zk-confetti" aria-hidden="true">
        {Array.from({ length: 28 }, (_, i) => <i key={i} style={{ "--x": `${(i * 37) % 100}%`, "--d": `${(i % 7) * 0.09}s`, "--c": ["#2874f0", "#fb641b", "#ffc107", "#388e3c", "#e91e63"][i % 5], "--r": `${(i * 53) % 360}deg` }} />)}
      </div>
      <div className="relative mx-auto flex min-h-full max-w-lg flex-col items-center justify-center gap-5 px-4 py-10 text-center">
        <span className="grid size-28 place-items-center rounded-full bg-white shadow-lg ring-8 ring-leaf/10"><SuccessMark size={72} className="text-leaf" /></span>
        <div>
          <h1 className="text-3xl font-extrabold">Order placed!</h1>
          <p className="mt-1 text-slate-600">Thank you. Your order <b>#{order.id}</b> is with the {order.parts.length > 1 ? `${order.parts.length} sellers` : "seller"}.</p>
        </div>
        <div className="w-full space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm">
          <div className="flex items-center gap-2">
            {items.slice(0, 4).map((i) => <Image key={i.id} src={i.image_url} alt={i.product_name} className="size-14 rounded-lg border border-slate-200 bg-slate-100 object-cover" />)}
            {items.length > 4 && <span className="grid size-14 place-items-center rounded-lg bg-slate-100 text-sm font-bold text-slate-600">+{items.length - 4}</span>}
            <p className="ml-auto text-right text-sm text-slate-500">{items.length} {items.length === 1 ? "item" : "items"}</p>
          </div>
          <dl className="space-y-2.5 border-t border-slate-100 pt-3 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-slate-500">Pay on delivery</dt><dd className="font-bold"><Money value={order.total} /></dd></div>
            <div className="flex justify-between gap-4"><dt className="text-slate-500">Arriving</dt><dd className="font-bold text-leaf">{day(from)} to {day(to)}</dd></div>
            {(a.line || a.city) && <div className="flex justify-between gap-4"><dt className="shrink-0 text-slate-500">Deliver to</dt><dd className="text-right font-medium">{[a.name, a.line, a.city, a.pincode].filter(Boolean).join(", ")}</dd></div>}
          </dl>
          <p className="rounded-lg bg-brand-soft px-3 py-2 text-xs text-brand-dark">Keep the cash ready. You can cancel until the delivery partner picks the parcel up.</p>
        </div>
        <div className="flex w-full flex-col gap-3 sm:flex-row">
          <Link to={firstPart ? `/orders/${firstPart}` : "/orders"} className="btn-accent flex-1 py-3 text-base">View order</Link>
          <Link to="/" className="btn-light flex-1 py-3 text-base">Continue shopping</Link>
        </div>
      </div>
    </div>
  );
}

export default function Checkout() {
  const addresses = useLoad("/addresses/");
  const cart = useLoad("/cart/");
  const { refreshCart } = useAuth();
  const [chosen, setChosen] = useState(null);
  const [done, setDone] = useState(null); // the order that was just placed: shows the success screen
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null); // the address being edited, or null for a new one
  const [error, setError] = useState("");
  const [addrError, setAddrError] = useState("");
  const [busy, setBusy] = useState(false);
  const [coupon, setCoupon] = useState(null); // { code, discount }
  const [couponError, setCouponError] = useState("");

  const list = addresses.data || [];
  const selected = chosen || list[0]?.id;
  const total = (cart.data || []).reduce((s, i) => s + i.price * i.quantity, 0);

  const applyCoupon = async (e) => {
    e.preventDefault();
    setCouponError("");
    try {
      setCoupon(await api("/coupons/apply/", { method: "POST", body: { code: e.target.code.value } }));
    } catch (err) {
      setCoupon(null);
      setCouponError(err.message);
    }
  };

  const save = async (e) => {
    e.preventDefault();
    setAddrError("");
    try {
      const body = Object.fromEntries(new FormData(e.target));
      const saved = editing
        ? await api(`/addresses/${editing.id}/`, { method: "PATCH", body })
        : await api("/addresses/", { method: "POST", body });
      setChosen(saved.id);
      setShowForm(false);
      setEditing(null);
      await addresses.reload();
    } catch (err) {
      setAddrError(err.message);
    }
  };

  const remove = async (a) => {
    if (!window.confirm("Delete this address? Orders you already placed keep it.")) return;
    setAddrError("");
    try {
      await api(`/addresses/${a.id}/`, { method: "DELETE" });
      if (chosen === a.id) setChosen(null);
      await addresses.reload();
    } catch (err) {
      setAddrError(err.message);
    }
  };

  const openForm = (address = null) => { setEditing(address); setShowForm(true); setAddrError(""); };

  const order = async () => {
    setBusy(true);
    setError("");
    try {
      const placed = await api("/orders/", { method: "POST", body: { address: selected, coupon: coupon?.code } });
      await refreshCart();
      setDone(placed);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  if (done) return <OrderPlaced order={done} />;

  if (cart.data?.length === 0) return <Empty>Your cart is empty. <Link to="/" className="font-bold text-brand">Find something to buy</Link></Empty>;

  return (
    <Page title="Checkout" state={addresses}>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-3">
          <Steps current={1} />
          <h2 className="text-xl font-bold">Delivery address</h2>
          {list.map((a) => (
            <div key={a.id} className={`card flex flex-wrap items-start gap-3 ${selected === a.id ? "border-brand bg-brand-soft/50" : ""}`}>
              <label className="flex flex-1 cursor-pointer gap-3">
                <input type="radio" name="address" className="mt-1 accent-brand" checked={selected === a.id} onChange={() => setChosen(a.id)} />
                <AddressText a={a} />
              </label>
              <div className="flex gap-3 text-sm font-semibold">
                <button type="button" className="text-brand hover:underline" aria-label={`Edit address of ${a.full_name}`} onClick={() => openForm(a)}>Edit</button>
                <button type="button" className="text-red-600 hover:underline" aria-label={`Delete address of ${a.full_name}`} onClick={() => remove(a)}>Delete</button>
              </div>
            </div>
          ))}
          {showForm || list.length === 0 ? (
            <form onSubmit={save} key={editing?.id || "new"} className="card grid gap-3 sm:grid-cols-2">
              <h3 className="text-lg font-bold sm:col-span-2">{editing ? "Edit address" : "Add a new address"}</h3>
              {FIELDS.map(([name, label]) => (
                <input key={name} name={name} placeholder={label} aria-label={label} required defaultValue={editing?.[name] || ""}
                  className={`input ${name === "line" ? "sm:col-span-2" : ""}`} />
              ))}
              <div className="flex gap-2 sm:col-span-2">
                <button className="btn">{editing ? "Save changes" : "Save address"}</button>
                {list.length > 0 && <button type="button" className="btn-light" onClick={() => { setShowForm(false); setEditing(null); }}>Cancel</button>}
              </div>
            </form>
          ) : (
            <button className="btn-light" onClick={() => openForm()}>+ Add new address</button>
          )}
          <ErrorText>{addrError}</ErrorText>
        </div>
        <aside className="card space-y-3 lg:sticky lg:top-36">
          <h2 className="text-xl font-bold">Order summary</h2>
          <ul className="max-h-48 space-y-2 overflow-y-auto border-b border-slate-200 pb-3 text-sm">
            {cart.data?.map((i) => (
              <li key={i.id} className="flex items-center gap-2.5">
                <Image src={i.image_url} alt="" className="size-10 shrink-0 rounded-lg bg-slate-50" />
                <span className="min-w-0 flex-1"><span className="line-clamp-1 font-semibold">{i.product_name}</span><span className="text-slate-500">{i.variant_name} × {i.quantity}</span></span>
                <span className="font-semibold">{money(i.price * i.quantity)}</span>
              </li>
            ))}
          </ul>
          {coupon ? (
            <div className="space-y-1 rounded-xl border border-green-200 bg-green-50 p-3 text-sm">
              <p className="font-semibold text-green-800">Coupon {coupon.code} applied{coupon.shop_name && ` (only on ${coupon.shop_name} products)`}</p>
              <p className="text-green-800">You save {money(coupon.discount)}</p>
              <button className="text-red-600" onClick={() => setCoupon(null)}>Remove</button>
            </div>
          ) : (
            <form onSubmit={applyCoupon} className="flex gap-2">
              <input name="code" className="input uppercase placeholder:normal-case" placeholder="Coupon code" aria-label="Coupon code" maxLength={20} required />
              <button className="btn-light">Apply</button>
            </form>
          )}
          {couponError && <p role="alert" className="text-sm text-red-700">{couponError}</p>}
          <div className="flex justify-between"><span>Items</span><Money value={total} /></div>
          {coupon && <div className="flex justify-between text-green-700"><span>Discount</span><span>− {money(coupon.discount)}</span></div>}
          <div className="flex justify-between border-t border-slate-200 pt-3 font-display text-xl font-extrabold"><span>To pay</span><Money value={coupon ? coupon.total : total} /></div>
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm">Payment method: <b>Cash on Delivery</b></p>
          <ErrorText>{error}</ErrorText>
          <p className="text-center text-xs text-slate-500">You pay nothing now. Return within 7 days of delivery.</p>
          <button className="btn-accent w-full py-3 text-base" disabled={!selected || !cart.data?.length || busy} onClick={order}>Place order</button>
        </aside>
      </div>
    </Page>
  );
}
