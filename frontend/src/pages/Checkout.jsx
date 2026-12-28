import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { Steps } from "../components/Steps.jsx";
import { AddressText, Empty, ErrorText, Image, Money, money, Page, SuccessMark, useLoad } from "../components/ui.jsx";

const FIELDS = [["full_name", "Full name"], ["phone", "Mobile number"], ["line", "House no, street, area"],
                ["city", "City"], ["state", "State"], ["pincode", "Pincode"]];

export default function Checkout() {
  const addresses = useLoad("/addresses/");
  const cart = useLoad("/cart/");
  const { refreshCart } = useAuth();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState(null);
  const [done, setDone] = useState(false); // order placed: show the success screen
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
      await api("/orders/", { method: "POST", body: { address: selected, coupon: coupon?.code } });
      await refreshCart();
      setDone(true);
      setTimeout(() => navigate("/orders", { state: { placed: true } }), 2300);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  if (done) return (
    <div className="zk-success-screen fixed inset-0 z-[60] grid place-items-center bg-white p-6 text-center" role="status">
      <div className="space-y-4">
        <SuccessMark size={120} className="mx-auto text-leaf" />
        <h1 className="text-3xl font-extrabold">Order placed</h1>
        <p className="text-slate-600">Pay in cash when it arrives.</p>
        <button className="btn" onClick={() => navigate("/orders", { state: { placed: true } })}>View my orders</button>
      </div>
    </div>
  );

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
