import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { AddressText, Empty, ErrorText, money, Page, useLoad } from "../components/ui.jsx";

const FIELDS = [["full_name", "Full name"], ["phone", "Mobile number"], ["line", "House no, street, area"],
                ["city", "City"], ["state", "State"], ["pincode", "Pincode"]];

export default function Checkout() {
  const addresses = useLoad("/addresses/");
  const cart = useLoad("/cart/");
  const { refreshCart } = useAuth();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState("");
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
    setError("");
    try {
      const saved = await api("/addresses/", { method: "POST", body: Object.fromEntries(new FormData(e.target)) });
      setChosen(saved.id);
      setShowForm(false);
      await addresses.reload();
    } catch (err) {
      setError(err.message);
    }
  };

  const order = async () => {
    setBusy(true);
    setError("");
    try {
      await api("/orders/", { method: "POST", body: { address: selected, coupon: coupon?.code } });
      await refreshCart();
      navigate("/orders", { state: { placed: true } });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  if (cart.data?.length === 0) return <Empty>Your cart is empty. <Link to="/" className="font-bold text-brand">Find something to buy</Link></Empty>;

  return (
    <Page title="Checkout" state={addresses}>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-3">
          <h2 className="text-xl font-bold">Delivery address</h2>
          {list.map((a) => (
            <label key={a.id} className={`card flex cursor-pointer gap-3 ${selected === a.id ? "border-brand bg-brand-soft/50" : ""}`}>
              <input type="radio" name="address" className="mt-1 accent-brand" checked={selected === a.id} onChange={() => setChosen(a.id)} />
              <AddressText a={a} />
            </label>
          ))}
          {showForm || list.length === 0 ? (
            <form onSubmit={save} className="card grid gap-3 sm:grid-cols-2">
              {FIELDS.map(([name, label]) => (
                <input key={name} name={name} placeholder={label} aria-label={label} required
                  className={`input ${name === "line" ? "sm:col-span-2" : ""}`} />
              ))}
              <button className="btn">Save address</button>
            </form>
          ) : (
            <button className="btn-light" onClick={() => setShowForm(true)}>+ Add new address</button>
          )}
        </div>
        <aside className="card space-y-3 lg:sticky lg:top-36">
          <h2 className="text-xl font-bold">Order summary</h2>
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
          <div className="flex justify-between"><span>Items</span><span>{money(total)}</span></div>
          {coupon && <div className="flex justify-between text-green-700"><span>Discount</span><span>− {money(coupon.discount)}</span></div>}
          <div className="flex justify-between border-t border-slate-200 pt-3 font-display text-xl font-extrabold"><span>To pay</span><span>{money(coupon ? coupon.total : total)}</span></div>
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm">Payment method: <b>Cash on Delivery</b></p>
          <ErrorText>{error}</ErrorText>
          <button className="btn-accent w-full py-3 text-base" disabled={!selected || !cart.data?.length || busy} onClick={order}>Place order</button>
        </aside>
      </div>
    </Page>
  );
}
