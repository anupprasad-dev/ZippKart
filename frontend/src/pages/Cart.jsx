import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { Empty, ErrorText, Image, money, Page, StockNote, useLoad } from "../components/ui.jsx";

export default function Cart() {
  const state = useLoad("/cart/");
  const { refreshCart } = useAuth();
  const [error, setError] = useState("");
  const items = state.data || [];
  const total = items.reduce((s, i) => s + i.price * i.quantity, 0);

  const change = async (item, method, body) => {
    setError("");
    try {
      await api(`/cart/${item.id}/`, { method, body });
    } catch (e) {
      setError(e.message);
    }
    await Promise.all([state.reload(), refreshCart()]);
  };

  return (
    <Page title="My Cart" state={state}>
      <ErrorText>{error}</ErrorText>
      {items.length === 0 ? (
        <Empty>Your cart is empty. <Link to="/" className="font-semibold text-brand">Shop now</Link></Empty>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
          <div className="space-y-3">
            {items.map((i) => (
              <div key={i.id} className="card flex gap-3">
                <Image src={i.image_url} alt={i.product_name} className="size-20 rounded-lg" />
                <div className="flex-1 space-y-1">
                  <Link to={`/product/${i.product_id}`} className="font-semibold">{i.product_name}</Link>
                  <p className="text-sm text-slate-500">{i.variant_name}</p>
                  <p className="font-bold">{money(i.price)}</p>
                  <StockNote stock={i.stock} />
                  <div className="flex flex-wrap items-center gap-2">
                    <button className="btn-light" aria-label="Decrease" disabled={i.quantity <= 1} onClick={() => change(i, "PATCH", { quantity: i.quantity - 1 })}>−</button>
                    <span className="w-6 text-center">{i.quantity}</span>
                    <button className="btn-light" aria-label="Increase" disabled={i.quantity >= i.stock} title={i.quantity >= i.stock ? "No more available" : undefined} onClick={() => change(i, "PATCH", { quantity: i.quantity + 1 })}>+</button>
                    <button className="ml-2 text-sm text-red-600" onClick={() => change(i, "DELETE")}>Remove</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <aside className="card h-fit space-y-3">
            <div className="flex justify-between text-lg font-bold"><span>Total</span><span>{money(total)}</span></div>
            <Link to="/checkout" className="btn w-full">Checkout</Link>
          </aside>
        </div>
      )}
    </Page>
  );
}
