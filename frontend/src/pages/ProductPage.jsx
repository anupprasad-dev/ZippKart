import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { ErrorText, Image, money, Page, useLoad } from "../components/ui.jsx";

export default function ProductPage() {
  const { id } = useParams();
  const state = useLoad(`/products/${id}/`);
  const { user, refreshCart } = useAuth();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const p = state.data;
  const variant = p?.variants.find((v) => v.id === chosen) || p?.variants.find((v) => v.stock > 0) || p?.variants[0];

  const add = async (buyNow) => {
    if (!user) return navigate("/login", { state: { from: `/product/${id}` } });
    setError("");
    setMessage("");
    setBusy(true);
    try {
      await api("/cart/", { method: "POST", body: { variant: variant.id, quantity: 1 } });
      await refreshCart();
      buyNow ? navigate("/cart") : setMessage("Added to cart.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page title="" state={state}>
      {p && (
        <div className="card grid gap-6 md:grid-cols-2">
          <Image src={p.image_url} alt={p.name} className="h-72 w-full rounded-lg md:h-96" />
          <div className="space-y-3">
            <p className="text-sm text-slate-500">{p.category_name} · Sold by {p.shop_name}</p>
            <h1 className="text-2xl font-bold">{p.name}</h1>
            {variant && <p className="text-3xl font-extrabold">{money(variant.price)}</p>}
            <div className="flex flex-wrap gap-2">
              {p.variants.map((v) => (
                <button key={v.id} onClick={() => setChosen(v.id)} disabled={v.stock === 0}
                  className={`btn-light ${v.id === variant.id ? "border-brand bg-violet-50 ring-2 ring-brand" : ""}`}>
                  {v.name}
                </button>
              ))}
            </div>
            <p className={`text-sm font-medium ${variant?.stock ? "text-green-700" : "text-red-600"}`}>
              {variant?.stock ? `${variant.stock} in stock` : "Out of stock"}
            </p>
            {(!user || user.role === "customer") && (
              <div className="flex gap-3">
                <button className="btn" disabled={busy || !variant?.stock} onClick={() => add(false)}>Add to cart</button>
                <button className="btn bg-orange-600 hover:bg-orange-700" disabled={busy || !variant?.stock} onClick={() => add(true)}>Buy now</button>
              </div>
            )}
            <ErrorText>{error}</ErrorText>
            {message && <p className="text-sm font-medium text-green-700">{message}</p>}
            <p className="text-sm">Cash on Delivery available.</p>
            <p className="whitespace-pre-line text-slate-700">{p.description}</p>
          </div>
        </div>
      )}
    </Page>
  );
}
