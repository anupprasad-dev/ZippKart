import { useState } from "react";
import { useTitle } from "../lib/site.js";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useCallback, useEffect } from "react";
import { CashIcon, ReturnIcon, TruckIcon } from "../components/icons.jsx";
import { date, ErrorText, Heart, Image, money, Page, Pager, ProductCard, Stars, StockNote, useLoad } from "../components/ui.jsx";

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
  useTitle(p?.name, p ? `${p.name} by ${p.shop_name}. ${p.description || ""}` : undefined);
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
        <div className="grid gap-8 pb-16 md:grid-cols-[1.05fr_1fr] md:pb-0">
          <Gallery key={p.id} images={p.images} name={p.name} />
          <div className="min-w-0 space-y-4">
            <p className="text-sm text-slate-500"><Link to={`/?category=${p.category}`} className="font-semibold hover:text-brand">{p.category_name}</Link>
              <span className="mx-2 text-slate-300">/</span>Sold by <Link to={`/shop/${p.seller_id}`} className="font-bold text-ink hover:text-brand hover:underline">{p.shop_name}</Link></p>
            <div className="flex items-start justify-between gap-3">
              <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl">{p.name}</h1>
              {(!user || user.role === "customer") && (
                <Heart on={wishlist.includes(p.id)} onClick={async () => (await toggleWishlist(p.id)) || navigate("/login", { state: { from: `/product/${id}` } })} />
              )}
            </div>
            <Stars value={p.avg_rating} count={p.review_count} />
            {variant && <div><p className="inline-block rounded-lg rounded-tr-3xl bg-accent px-4 py-1.5 font-display text-3xl font-extrabold">{money(variant.price)}</p></div>}
            <div className="flex flex-wrap gap-2" role="group" aria-label="Choose an option">
              {p.variants.map((v) => (
                <button key={v.id} onClick={() => setChosen(v.id)} disabled={v.stock === 0} aria-pressed={v.id === variant.id}
                  className={`min-w-14 rounded-xl border-2 px-4 py-2 text-sm font-bold disabled:cursor-not-allowed disabled:text-slate-400 disabled:line-through ${v.id === variant.id ? "border-brand bg-brand-soft text-brand" : "border-slate-200 bg-white hover:border-slate-400"}`}>
                  {v.name}
                </button>
              ))}
            </div>
            <StockNote stock={variant?.stock ?? 0} className="text-sm" />
            {(!user || user.role === "customer") && (
              <div className="flex flex-wrap gap-3">
                <button className="btn px-7 py-3 text-base" disabled={busy || !variant?.stock} onClick={() => add(false)}>Add to cart</button>
                <button className="btn-accent px-7 py-3 text-base" disabled={busy || !variant?.stock} onClick={() => add(true)}>Buy now</button>
              </div>
            )}
            <ErrorText>{error}</ErrorText>
            {message && <p role="status" className="flex items-center gap-3 rounded-xl border border-green-200 bg-green-50 px-3.5 py-2.5 text-sm font-semibold text-green-800">{message} <Link to="/cart" className="font-bold text-brand underline">View cart</Link></p>}
            <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white text-sm">
              <li className="flex items-center gap-3 px-4 py-3"><CashIcon className="text-brand" />Cash on Delivery available.</li>
              <li className="flex items-center gap-3 px-4 py-3"><TruckIcon className="text-brand" />Delivered to your door by a Zippkart partner.</li>
              <li className="flex items-center gap-3 px-4 py-3"><ReturnIcon className="text-brand" />Return within 7 days of delivery.</li>
            </ul>
            {p.description && (
              <div className="space-y-1">
                <h2 className="text-lg font-bold">About this product</h2>
                <p className="max-w-prose whitespace-pre-line leading-relaxed text-slate-700">{p.description}</p>
              </div>
            )}
          </div>
        </div>
      )}
      {p && <Reviews productId={p.id} onSaved={state.reload} />}
      {p && <ProductRow key={`s${p.id}`} title={`More from ${p.shop_name}`} url={`/products/?seller=${p.seller_id}`} skip={p.id} more={`/shop/${p.seller_id}`} />}
      {p && <ProductRow key={`c${p.id}`} title="You may also like" url={`/products/?category=${p.category}`} skip={p.id} more={`/?category=${p.category}`} />}
      {p && variant && (!user || user.role === "customer") && <div aria-hidden="true" className="h-16 md:hidden" />}
      {p && variant && (!user || user.role === "customer") && (
        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:hidden">
          <div className="min-w-0 flex-1">
            <p className="font-display text-xl font-extrabold leading-none">{money(variant.price)}</p>
            <StockNote stock={variant.stock} className="text-xs" />
          </div>
          <button className="btn px-5" disabled={busy || !variant.stock} onClick={() => add(false)}>Add to cart</button>
          <button className="btn-accent px-5" disabled={busy || !variant.stock} onClick={() => add(true)}>Buy now</button>
        </div>
      )}
    </Page>
  );
}

// images[0] is the cover photo the seller chose, so the page opens on it.
function Gallery({ images, name }) {
  const [index, setIndex] = useState(0);
  if (!images.length) return <Image src="" alt={name} className="h-80 w-full rounded-2xl md:h-[30rem]" />;
  const shown = images[Math.min(index, images.length - 1)];
  return (
    <div className="min-w-0 space-y-2">{/* min-w-0: lets the thumbnail row scroll instead of widening the page */}
      <Image src={shown.url} alt={`${name}, photo ${index + 1} of ${images.length}`} className="h-80 w-full rounded-2xl border border-slate-200 bg-white p-4 md:h-[30rem]" />
      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto p-1">
          {images.map((img, i) => (
            <button key={img.id} type="button" onClick={() => setIndex(i)} aria-label={`Show photo ${i + 1}`} aria-current={i === index}
              className={`size-16 shrink-0 overflow-hidden rounded-xl border-2 bg-white ${i === index ? "border-brand" : "border-slate-200 hover:border-slate-400"}`}>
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
    <section className="mt-10 max-w-3xl space-y-4">
      <h2 className="text-2xl font-bold">Ratings and reviews</h2>
      {mine?.can_review && (
        <form onSubmit={save} key={mine.review?.id || "new"} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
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
        <div key={r.id} className="border-t border-slate-200 pt-4">
          <p className="text-amber-500" aria-label={`${r.rating} stars`}>{"★".repeat(r.rating)}<span className="text-slate-300">{"★".repeat(5 - r.rating)}</span></p>
          {r.comment && <p className="whitespace-pre-line text-sm">{r.comment}</p>}
          <p className="text-xs text-slate-500">{r.user_name} · {date(r.created_at)}</p>
        </div>
      ))}
      <Pager data={list.data} page={page} setPage={setPage} />
    </section>
  );
}

// A short row of other products. Hidden when there is nothing else to show.
function ProductRow({ title, url, skip, more }) {
  const { user, wishlist, toggleWishlist } = useAuth();
  const navigate = useNavigate();
  const list = useLoad(url).data?.results.filter((x) => x.id !== skip).slice(0, 4) || [];
  if (!list.length) return null;
  return (
    <section className="mt-12 space-y-3">
      <div className="flex items-end justify-between gap-3">
        <h2 className="text-2xl font-bold">{title}</h2>
        <Link to={more} className="text-sm font-bold text-brand hover:underline">See all</Link>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
        {list.map((x) => (
          <ProductCard key={x.id} p={x}
            heart={(!user || user.role === "customer") && <Heart on={wishlist.includes(x.id)} onClick={async () => (await toggleWishlist(x.id)) || navigate("/login")} />} />
        ))}
      </div>
    </section>
  );
}
