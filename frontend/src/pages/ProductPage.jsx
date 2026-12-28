import { useState } from "react";
import { SITE, useTitle } from "../lib/site.js";
import { Link, useNavigate, useParams } from "react-router-dom";
import { flyToCart } from "../lib/effects.js";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useCallback, useEffect } from "react";
import { CashIcon, ReturnIcon, TruckIcon } from "../components/icons.jsx";
import { date, ErrorText, Heart, Image, Money, money, Page, Pager, ProductCard, Stars, StockNote, SuccessMark, useLoad } from "../components/ui.jsx";

const RECENT_KEY = "zk_recent";
const readRecent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch { return []; } };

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
  const canBuy = !user || user.role === "customer";

  // remember this product for the "Recently viewed" row (this browser only, newest first, at most 12)
  const productId = p?.id;
  useEffect(() => {
    if (!productId) return;
    try { localStorage.setItem(RECENT_KEY, JSON.stringify([productId, ...readRecent().filter((x) => x !== productId)].slice(0, 12))); } catch { /* storage blocked */ }
  }, [productId]);

  const add = async (buyNow) => {
    if (!user) return navigate("/login", { state: { from: `/product/${id}` } });
    setError("");
    setMessage("");
    setBusy(true);
    try {
      await api("/cart/", { method: "POST", body: { variant: variant.id, quantity: 1 } });
      await refreshCart();
      if (buyNow) navigate("/cart");
      else { setMessage("Added to cart."); flyToCart(document.querySelector("[data-fly-source] img")); }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const buttons = (
    <div className="flex flex-wrap gap-3">
      <button className="btn px-7 py-3 text-base" disabled={busy || !variant?.stock} onClick={() => add(false)}>Add to cart</button>
      <button className="btn-accent px-7 py-3 text-base" disabled={busy || !variant?.stock} onClick={() => add(true)}>Buy now</button>
    </div>
  );

  return (
    <Page title="" state={state}>
      {p && (
        <div className="grid gap-8 pb-4 md:grid-cols-[1.05fr_1fr]">
          <div className="min-w-0 md:sticky md:top-36 md:self-start">
            <Gallery key={p.id} images={p.images} name={p.name} />
          </div>
          <div className="min-w-0 space-y-5">
            <div className="space-y-2">
              <p className="text-sm text-slate-500"><Link to={`/?category=${p.category}`} className="font-semibold hover:text-brand">{p.category_name}</Link></p>
              <div className="flex items-start justify-between gap-3">
                <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl">{p.name}</h1>
                {canBuy && <Heart on={wishlist.includes(p.id)} onClick={async () => (await toggleWishlist(p.id)) || navigate("/login", { state: { from: `/product/${id}` } })} />}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Stars value={p.avg_rating} count={p.review_count} />
                {p.review_count > 0 && <a href="#reviews" className="text-sm font-semibold text-brand hover:underline">See all reviews</a>}
                <a href="#questions" className="text-sm font-semibold text-brand hover:underline">{p.question_count} {p.question_count === 1 ? "question" : "questions"}</a>
              </div>
            </div>

            {variant && (
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <p className="font-display text-4xl font-extrabold tracking-tight"><Money value={variant.price} /></p>
                {variant.discount_percent > 0 && (
                  <>
                    <s className="text-lg text-slate-400" aria-label={`Printed price ${money(variant.mrp)}`}>{money(variant.mrp)}</s>
                    <span className="text-lg font-extrabold text-leaf">{variant.discount_percent}% off</span>
                  </>
                )}
              </div>
            )}

            {p.variants.length > 1 || p.variants[0]?.name !== "Default" ? (
              <div className="space-y-2">
                <p className="text-sm font-bold">Choose an option: <span className="font-semibold text-slate-600">{variant?.name}</span></p>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Choose an option">
                  {p.variants.map((v) => (
                    <button key={v.id} onClick={() => setChosen(v.id)} disabled={v.stock === 0} aria-pressed={v.id === variant.id}
                      className={`min-w-28 rounded-xl border-2 px-4 py-2 text-left text-sm disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400 ${v.id === variant.id ? "border-brand bg-brand-soft" : "border-slate-200 bg-white hover:border-slate-400"}`}>
                      <span className="block font-bold">{v.name}</span>
                      <span className="block font-semibold">{money(v.price)}</span>
                      {v.stock === 0 ? <span className="block text-xs font-semibold text-red-600">Out of stock</span>
                        : v.stock < 5 ? <span className="block text-xs font-semibold text-orange-700">{v.stock} left</span> : null}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <StockNote stock={variant?.stock ?? 0} className="text-sm" />

            {canBuy && <div className="hidden md:block">{buttons}</div>}
            <ErrorText>{error}</ErrorText>
            {message && <p role="status" className="flex items-center gap-3 rounded-xl border border-green-200 bg-green-50 px-3.5 py-2.5 text-sm font-semibold text-green-800"><SuccessMark size={18} />{message} <Link to="/cart" className="font-bold text-brand underline">View cart</Link></p>}

            <Delivery />

            <SellerCard sellerId={p.seller_id} />

            <ul className="grid grid-cols-3 gap-2 text-center text-xs font-semibold">
              <li className="space-y-1 rounded-xl border border-slate-200 bg-white px-2 py-3"><CashIcon className="mx-auto text-brand" />Cash on delivery</li>
              <li className="space-y-1 rounded-xl border border-slate-200 bg-white px-2 py-3"><ReturnIcon className="mx-auto text-brand" />{SITE.returnDays} day returns</li>
              <li className="space-y-1 rounded-xl border border-slate-200 bg-white px-2 py-3"><TruckIcon className="mx-auto text-brand" />Zippkart delivery partner</li>
            </ul>
            <p className="text-sm text-slate-600">Have a coupon? You can apply it at checkout.</p>

            {p.highlights.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-lg font-bold">Key features</h2>
                <ul className="space-y-1.5">
                  {p.highlights.map((h, i) => (
                    <li key={i} className="flex gap-2.5 text-slate-700"><span aria-hidden="true" className="mt-0.5 text-leaf">✓</span>{h}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}

      {p && (p.description || p.specs.length > 0) && (
        <div className="mt-8 grid gap-8 lg:grid-cols-2">
          {p.description && (
            <section className="space-y-2">
              <h2 className="text-2xl font-bold">About this product</h2>
              <p className="max-w-prose whitespace-pre-line leading-relaxed text-slate-700">{p.description}</p>
            </section>
          )}
          {p.specs.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-2xl font-bold">Specifications</h2>
              <dl className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white text-sm">
                {p.specs.map((row, i) => (
                  <div key={i} className="grid grid-cols-[1fr_2fr] gap-3 px-4 py-2.5">
                    <dt className="font-semibold text-slate-500">{row.key}</dt>
                    <dd className="min-w-0 break-words">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
      )}

      {p && <Reviews product={p} onSaved={state.reload} />}
      {p && <Questions productId={p.id} onAsked={state.reload} />}
      {p && <ProductRow key={`s${p.id}`} title={`More from ${p.shop_name}`} url={`/products/?seller=${p.seller_id}`} skip={p.id} more={`/shop/${p.seller_id}`} />}
      {p && <ProductRow key={`c${p.id}`} title="You may also like" url={`/products/?category=${p.category}`} skip={p.id} more={`/?category=${p.category}`} />}
      {p && <RecentRow key={`r${p.id}`} skip={p.id} />}
      {p && variant && canBuy && <div aria-hidden="true" className="h-16 md:hidden" />}
      {p && variant && canBuy && (
        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:hidden">
          <div className="min-w-0 flex-1">
            <p className="font-display text-xl font-extrabold leading-none"><Money value={variant.price} /></p>
            {variant.discount_percent > 0 ? <p className="text-xs"><s className="text-slate-400">{money(variant.mrp)}</s> <b className="text-leaf">{variant.discount_percent}% off</b></p>
              : <StockNote stock={variant.stock} className="text-xs" />}
          </div>
          <button className="btn px-5" disabled={busy || !variant.stock} onClick={() => add(false)}>Add to cart</button>
          <button className="btn-accent px-5" disabled={busy || !variant.stock} onClick={() => add(true)}>Buy now</button>
        </div>
      )}
    </Page>
  );
}

// Delivery estimate for a pincode. We do not check which pincodes we serve yet, so this is only a usual-time guide.
function Delivery() {
  const [pin, setPin] = useState(() => { try { return localStorage.getItem("zk_pin") || ""; } catch { return ""; } });
  const [shown, setShown] = useState(pin);
  const [error, setError] = useState("");
  const [from, to] = SITE.deliveryDays;
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }); };
  const check = (e) => {
    e.preventDefault();
    if (!/^[1-9]\d{5}$/.test(pin)) return setError("Enter a 6 digit pincode.");
    setError("");
    setShown(pin);
    try { localStorage.setItem("zk_pin", pin); } catch { /* storage blocked */ }
  };
  return (
    <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4" aria-label="Delivery">
      <h2 className="flex items-center gap-2 font-bold"><TruckIcon className="text-brand" />Delivery</h2>
      <form onSubmit={check} className="flex gap-2">
        <input className="input max-w-44" inputMode="numeric" maxLength="6" placeholder="Pincode" aria-label="Delivery pincode" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
        <button className="btn-light">Check</button>
      </form>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {shown && !error ? (
        <p className="text-sm">To <b>{shown}</b>: usually delivered between <b>{day(from)}</b> and <b>{day(to)}</b>. Pay cash at the door.</p>
      ) : (
        <p className="text-sm text-slate-500">Enter your pincode to see when it usually arrives.</p>
      )}
    </section>
  );
}

function SellerCard({ sellerId }) {
  const shop = useLoad(`/shops/${sellerId}/`).data;
  if (!shop) return null;
  return (
    <section className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4" aria-label="Seller">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand font-display text-xl font-extrabold text-white" aria-hidden="true">{shop.shop_name[0]?.toUpperCase()}</span>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-slate-500">Sold by</p>
        <Link to={`/shop/${shop.id}`} className="block truncate font-bold hover:text-brand hover:underline">{shop.shop_name}</Link>
        <div className="flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
          <Stars value={shop.avg_rating ? Number(shop.avg_rating).toFixed(1) : 0} count={shop.review_count} />
          <span>{shop.product_count} {shop.product_count === 1 ? "product" : "products"}</span>
        </div>
      </div>
      <Link to={`/shop/${shop.id}`} className="btn-light shrink-0">Visit shop</Link>
    </section>
  );
}

// images[0] is the cover photo the seller chose, so the page opens on it.
function Gallery({ images, name }) {
  const [index, setIndex] = useState(0);
  if (!images.length) return <Image src="" alt={name} className="h-80 w-full rounded-xl md:h-[30rem]" />;
  const shown = images[Math.min(index, images.length - 1)];
  return (
    <div className="min-w-0 space-y-2">{/* min-w-0: lets the thumbnail row scroll instead of widening the page */}
      <div data-fly-source><Image src={shown.url} alt={`${name}, photo ${index + 1} of ${images.length}`} className="h-80 w-full rounded-xl border border-slate-200 bg-white p-4 md:h-[30rem]" /></div>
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

function Reviews({ product, onSaved }) {
  const productId = product.id;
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
    <section id="reviews" className="mt-12 max-w-3xl scroll-mt-40 space-y-4">
      <h2 className="text-2xl font-bold">Ratings and reviews</h2>
      {product.review_count > 0 && (
        <div className="flex flex-wrap items-center gap-6 rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-center">
            <p className="font-display text-5xl font-extrabold">{product.avg_rating}<span className="text-2xl text-amber-500"> ★</span></p>
            <p className="text-sm text-slate-500">{product.review_count} {product.review_count === 1 ? "rating" : "ratings"}</p>
          </div>
          <ul className="min-w-48 flex-1 space-y-1.5" aria-label="Ratings by stars">
            {[5, 4, 3, 2, 1].map((star) => {
              const n = product.rating_breakdown?.[star] || 0;
              return (
                <li key={star} className="flex items-center gap-2 text-sm">
                  <span className="w-8 shrink-0 font-semibold">{star} ★</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200"><span className="block h-full rounded-full bg-leaf" style={{ width: `${(n * 100) / product.review_count}%` }} /></span>
                  <span className="w-8 shrink-0 text-right text-slate-500">{n}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {mine?.can_review && (
        <form onSubmit={save} key={mine.review?.id || "new"} className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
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
        {more && <Link to={more} className="text-sm font-bold text-brand hover:underline">See all</Link>}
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

// Questions from customers, answered by the seller. Anyone can read them.
function Questions({ productId, onAsked }) {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const list = useLoad(`/products/${productId}/questions/?page=${page}`);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const ask = async (e) => {
    e.preventDefault();
    const form = e.target;
    setBusy(true);
    setError("");
    try {
      await api(`/products/${productId}/questions/`, { method: "POST", body: { text: form.text.value } });
      form.reset();
      setPage(1);
      await Promise.all([list.reload(), onAsked()]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="questions" className="mt-12 max-w-3xl scroll-mt-40 space-y-4">
      <h2 className="text-2xl font-bold">Questions and answers</h2>
      {user?.role === "customer" ? (
        <form onSubmit={ask} className="flex flex-wrap gap-2">
          <input name="text" className="input min-w-0 flex-1" minLength="5" maxLength="300" required placeholder="Ask the seller a question about this product" aria-label="Your question" />
          <button className="btn" disabled={busy}>Ask</button>
        </form>
      ) : !user ? (
        <p className="text-sm text-slate-600"><Link to="/login" state={{ from: `/product/${productId}` }} className="font-bold text-brand underline">Log in</Link> to ask a question.</p>
      ) : null}
      <ErrorText>{error}</ErrorText>
      {list.data?.results.length === 0 && <p className="text-sm text-slate-500">No questions yet. Be the first to ask.</p>}
      {list.data?.results.map((q) => (
        <div key={q.id} className="space-y-1 border-t border-slate-200 pt-4">
          <p className="font-semibold"><span className="mr-2 text-brand">Q</span>{q.text}</p>
          {q.answer ? <p className="text-slate-700"><span className="mr-2 font-bold text-leaf">A</span>{q.answer}</p>
            : <p className="text-sm text-slate-500">Waiting for the seller to answer.</p>}
          <p className="text-xs text-slate-500">{q.user_name} · {date(q.created_at)}</p>
        </div>
      ))}
      <Pager data={list.data} page={page} setPage={setPage} />
    </section>
  );
}

// Products this browser looked at recently, taken from localStorage.
function RecentRow({ skip }) {
  const ids = readRecent().filter((x) => x !== skip).slice(0, 8);
  return ids.length ? <ProductRow title="Recently viewed" url={`/products/?ids=${ids.join(",")}`} skip={skip} more={null} /> : null;
}
