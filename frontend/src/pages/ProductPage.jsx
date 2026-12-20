import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useCallback, useEffect } from "react";
import { date, ErrorText, Heart, Image, money, Page, Pager, Stars, StockNote, useLoad } from "../components/ui.jsx";

export default function ProductPage() {
  const { id } = useParams();
  const state = useLoad(`/products/${id}/`);
  const { user, refreshCart, wishlist, toggleWishlist } = useAuth();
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
          <Gallery key={p.id} images={p.images} name={p.name} />
          <div className="space-y-3">
            <p className="text-sm text-slate-500">{p.category_name} · Sold by {p.shop_name}</p>
            <div className="flex items-start justify-between gap-2">
              <h1 className="text-2xl font-bold">{p.name}</h1>
              {(!user || user.role === "customer") && (
                <Heart on={wishlist.includes(p.id)} onClick={async () => (await toggleWishlist(p.id)) || navigate("/login", { state: { from: `/product/${id}` } })} />
              )}
            </div>
            <Stars value={p.avg_rating} count={p.review_count} />
            {variant && <p className="text-3xl font-extrabold">{money(variant.price)}</p>}
            <div className="flex flex-wrap gap-2">
              {p.variants.map((v) => (
                <button key={v.id} onClick={() => setChosen(v.id)} disabled={v.stock === 0}
                  className={`btn-light ${v.id === variant.id ? "border-brand bg-violet-50 ring-2 ring-brand" : ""}`}>
                  {v.name}
                </button>
              ))}
            </div>
            <StockNote stock={variant?.stock ?? 0} className="text-sm" />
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
      {p && <Reviews productId={p.id} onSaved={state.reload} />}
    </Page>
  );
}

// images[0] is the cover photo the seller chose, so the page opens on it.
function Gallery({ images, name }) {
  const [index, setIndex] = useState(0);
  if (!images.length) return <Image src="" alt={name} className="h-72 w-full rounded-lg md:h-96" />;
  const shown = images[Math.min(index, images.length - 1)];
  return (
    <div className="min-w-0 space-y-2">{/* min-w-0: lets the thumbnail row scroll instead of widening the page */}
      <Image src={shown.url} alt={`${name}, photo ${index + 1} of ${images.length}`} className="h-72 w-full rounded-lg bg-white md:h-96" />
      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto p-1">
          {images.map((img, i) => (
            <button key={img.id} type="button" onClick={() => setIndex(i)} aria-label={`Show photo ${i + 1}`} aria-current={i === index}
              className={`size-16 shrink-0 overflow-hidden rounded-lg border-2 bg-white ${i === index ? "border-brand" : "border-slate-200 hover:border-slate-400"}`}>
              <img src={img.url} alt="" loading="lazy" className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Reviews({ productId, onSaved }) {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const list = useLoad(`/products/${productId}/reviews/?page=${page}`);
  const [mine, setMine] = useState(null); // { can_review, review }
  const [rating, setRating] = useState(5);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const loadMine = useCallback(() => {
    if (user?.role !== "customer") return;
    api(`/products/${productId}/my-review/`).then((m) => {
      setMine(m);
      if (m.review) setRating(m.review.rating);
    }).catch(() => {});
  }, [user, productId]);
  useEffect(loadMine, [loadMine]);

  const save = async (e) => {
    e.preventDefault();
    const comment = e.target.comment.value;
    setBusy(true);
    setError("");
    try {
      await api(`/products/${productId}/reviews/`, { method: "POST", body: { rating, comment } });
      setPage(1);
      await Promise.all([list.reload(), onSaved(), loadMine()]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card mt-4 space-y-3">
      <h2 className="text-lg font-bold">Ratings and reviews</h2>
      {mine?.can_review && (
        <form onSubmit={save} key={mine.review?.id || "new"} className="space-y-2 rounded-lg bg-slate-50 p-3">
          <p className="text-sm font-semibold">{mine.review ? "Edit your review" : "Rate this product"}</p>
          <div className="flex gap-1" role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star`}
                onClick={() => setRating(n)} className={`text-3xl ${n <= rating ? "text-amber-500" : "text-slate-300"}`}>★</button>
            ))}
          </div>
          <textarea name="comment" className="input" rows="3" maxLength={1000} placeholder="Write your review (optional)" defaultValue={mine.review?.comment || ""} />
          <ErrorText>{error}</ErrorText>
          <button className="btn" disabled={busy}>{mine.review ? "Update review" : "Submit review"}</button>
        </form>
      )}
      {mine && !mine.can_review && <p className="text-sm text-slate-500">You can review this product after it is delivered to you.</p>}
      {list.data?.results.length === 0 && <p className="text-sm text-slate-500">No reviews yet.</p>}
      {list.data?.results.map((r) => (
        <div key={r.id} className="border-t border-slate-100 pt-3">
          <p className="text-amber-500" aria-label={`${r.rating} stars`}>{"★".repeat(r.rating)}<span className="text-slate-300">{"★".repeat(5 - r.rating)}</span></p>
          {r.comment && <p className="whitespace-pre-line text-sm">{r.comment}</p>}
          <p className="text-xs text-slate-500">{r.user_name} · {date(r.created_at)}</p>
        </div>
      ))}
      <Pager data={list.data} page={page} setPage={setPage} />
    </section>
  );
}
