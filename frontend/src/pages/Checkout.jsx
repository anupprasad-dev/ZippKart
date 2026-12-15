import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { AddressText, ErrorText, money, Page, useLoad } from "../components/ui.jsx";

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

  const list = addresses.data || [];
  const selected = chosen || list[0]?.id;
  const total = (cart.data || []).reduce((s, i) => s + i.price * i.quantity, 0);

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
      await api("/orders/", { method: "POST", body: { address: selected } });
      await refreshCart();
      navigate("/orders", { state: { placed: true } });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  if (cart.data?.length === 0) return <p className="card text-center">Your cart is empty. <Link to="/" className="text-brand">Shop now</Link></p>;

  return (
    <Page title="Checkout" state={addresses}>
      <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
        <div className="space-y-3">
          {list.map((a) => (
            <label key={a.id} className="card flex cursor-pointer gap-3">
              <input type="radio" name="address" checked={selected === a.id} onChange={() => setChosen(a.id)} />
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
        <aside className="card h-fit space-y-3">
          <div className="flex justify-between text-lg font-bold"><span>To pay</span><span>{money(total)}</span></div>
          <p className="text-sm">Payment method: <b>Cash on Delivery</b></p>
          <ErrorText>{error}</ErrorText>
          <button className="btn w-full" disabled={!selected || !cart.data?.length || busy} onClick={order}>Place order</button>
        </aside>
      </div>
    </Page>
  );
}
