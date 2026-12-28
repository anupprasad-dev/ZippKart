import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { Steps } from "../components/Steps.jsx";
import { Empty, ErrorText, Image, Money, money, Page, StockNote, useLoad } from "../components/ui.jsx";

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
        <Empty>Your cart is empty. <Link to="/" className="font-bold text-brand">Find something to buy</Link></Empty>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
          <div className="space-y-3">
            <Steps current={0} />
            {items.map((i) => (
              <div key={i.id} className="card flex gap-3">
                <Image src={i.image_url} alt={i.product_name} className="size-24 shrink-0 rounded-xl bg-slate-50 p-1" />
                <div className="flex-1 space-y-1">
                  <Link to={`/product/${i.product_id}`} title={i.product_name} className="line-clamp-2 font-display text-lg font-bold leading-tight hover:text-brand">{i.product_name}</Link>
                  <p className="text-sm text-slate-500">{i.variant_name}</p>
                  <p className="font-display text-lg font-extrabold"><Money value={i.price} />{i.quantity > 1 && <span className="ml-2 text-sm font-semibold text-slate-500">× {i.quantity} = <Money value={i.price * i.quantity} /></span>}</p>
                  <StockNote stock={i.stock} />
                  <div className="flex flex-wrap items-center gap-2">
                    <button className="btn-light" aria-label={i.quantity <= 1 ? "Remove from cart" : "Decrease"} title={i.quantity <= 1 ? "Remove from cart" : undefined} onClick={() => (i.quantity <= 1 ? change(i, "DELETE") : change(i, "PATCH", { quantity: i.quantity - 1 }))}>{i.quantity <= 1 ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6" /></svg> : "−"}</button>
                    <span className="w-6 text-center">{i.quantity}</span>
                    <button className="btn-light" aria-label="Increase" disabled={i.quantity >= i.stock} title={i.quantity >= i.stock ? "No more available" : undefined} onClick={() => change(i, "PATCH", { quantity: i.quantity + 1 })}>+</button>
                    <button className="ml-2 text-sm text-red-600" onClick={() => change(i, "DELETE")}>Remove</button>
                  </div>
                </div>
              </div>
            ))}
            <Link to="/" className="inline-block text-sm font-bold text-brand hover:underline">← Continue shopping</Link>
          </div>
          <aside className="card space-y-4 lg:sticky lg:top-36">
            <h2 className="text-xl font-bold">Order summary</h2>
            <div className="flex justify-between text-slate-600"><span>{items.reduce((n, i) => n + i.quantity, 0) === 1 ? "1 item" : `${items.reduce((n, i) => n + i.quantity, 0)} items`}</span><Money value={total} /></div>
            <div className="flex justify-between border-t border-slate-200 pt-3 font-display text-xl font-extrabold"><span>Total</span><Money value={total} /></div>
            <p className="text-sm text-slate-500">Pay in cash when your order arrives. Coupons are added at checkout.</p>
            <Link to="/checkout" className="btn-accent w-full py-3 text-base">Go to checkout</Link>
          </aside>
        </div>
      )}
    </Page>
  );
}
