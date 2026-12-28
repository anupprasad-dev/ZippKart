import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { ChevronIcon, SearchIcon } from "../components/icons.jsx";
import { Filters, activeFilters } from "../components/Filters.jsx";
import { bestDeal, Empty, GridSkeleton, Heart, Image, Page, Pager, ProductCard, useLoad } from "../components/ui.jsx";
import { useTitle } from "../lib/site.js";

// A picture for each category, chosen from the name. Anything else gets a shopping bag.
const EMOJI = [
  [/mobile|phone/i, "📱"], [/electronic|laptop|gadget/i, "💻"], [/fashion|cloth|wear/i, "👗"], [/beauty|cosmetic/i, "💄"],
  [/book/i, "📚"], [/grocer|food/i, "🛒"], [/home|kitchen|furniture/i, "🏠"], [/toy|kid|baby/i, "🧸"], [/sport|fitness/i, "🏏"],
];
const emojiFor = (name) => EMOJI.find(([re]) => re.test(name))?.[1] || "🛍️";

// The white strip of round category buttons right under the header.
function CategoryStrip({ categories }) {
  if (!categories.length) return null;
  return (
    <nav aria-label="Shop by category" className="bg-white shadow-[0_0_0_100vmax_#fff] [clip-path:inset(0_-100vmax)]">
      <ul className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-2 py-3 sm:justify-center sm:gap-4">
        {categories.map((c) => (
          <li key={c.id} className="shrink-0">
            <Link to={`/?category=${c.id}`} className="group flex w-20 flex-col items-center gap-1.5 text-center sm:w-24">
              <span aria-hidden="true" className="grid size-14 place-items-center rounded-full bg-brand-soft text-3xl transition group-hover:scale-110 sm:size-16 sm:text-4xl">{emojiFor(c.name)}</span>
              <span className="line-clamp-1 text-[13px] font-medium group-hover:text-brand">{c.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const SLIDES = [
  { tone: "from-[#2874f0] to-[#0b3d91]", title: "Cash on delivery on every order", text: "Pay at your door. Nothing to pay online.", cta: "Shop now", to: "#products" },
  { tone: "from-[#f06a1a] to-[#b93a00]", title: "Biggest savings from independent sellers", text: "Look for the green OFF tag on products.", cta: "See top deals", to: "#deals" },
  { tone: "from-[#1b8a5a] to-[#0a4d33]", title: "7 day returns, easy refunds", text: "Not happy? Return it and get your money back.", cta: "Learn more", to: "/returns" },
  { tone: "from-[#7b3fe4] to-[#3f1a91]", title: "Got something to sell?", text: "Open your shop on Zippkart for free.", cta: "Become a seller", to: "/register" },
];

// A banner that slides on its own every 4 seconds; the dots and arrows let you move it yourself.
function Hero({ products }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const pics = products.filter((p) => p.image_url);
  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setI((n) => (n + 1) % SLIDES.length), 4000);
    return () => clearInterval(t);
  }, [paused]);
  const go = (n) => setI((n + SLIDES.length) % SLIDES.length);
  const link = (to) => (to.startsWith("#") ? { href: to } : null);
  return (
    <section className="relative overflow-hidden rounded-lg" aria-roledescription="carousel" aria-label="Offers"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="relative overflow-hidden rounded-lg">
        <div className="flex transition-transform duration-500 ease-out motion-reduce:transition-none" style={{ transform: `translateX(-${i * 100}%)` }}>
          {SLIDES.map((s, n) => (
            <div key={s.title} aria-hidden={n !== i} className={`relative flex min-h-48 w-full shrink-0 items-center justify-between gap-4 overflow-hidden bg-gradient-to-r p-6 text-white sm:min-h-64 sm:p-12 ${s.tone}`}>
              <div className="relative z-[1] max-w-lg space-y-3">
                <h2 className="text-2xl font-bold leading-tight sm:text-4xl">{s.title}</h2>
                <p className="text-sm text-white/90 sm:text-lg">{s.text}</p>
                {link(s.to) ? <a {...link(s.to)} tabIndex={n === i ? 0 : -1} className="btn-accent mt-1 px-6">{s.cta}</a> : <Link to={s.to} tabIndex={n === i ? 0 : -1} className="btn-accent mt-1 px-6">{s.cta}</Link>}
              </div>
              <div className="relative z-[1] hidden shrink-0 gap-3 sm:flex">
                {pics.slice(n % 2, (n % 2) + 3).map((p) => (
                  <Image key={p.id} src={p.image_url} alt="" className="size-36 rounded-lg border-4 border-white/90 bg-white object-cover shadow-lg lg:size-44" />
                ))}
              </div>
              <span aria-hidden="true" className="absolute -right-20 -top-20 size-72 rounded-full bg-white/10" />
            </div>
          ))}
        </div>
        {[["Previous", -1, "left-0 rounded-r-md rotate-180"], ["Next", 1, "right-0 rounded-l-md"]].map(([label, d, pos]) => (
          <button key={label} onClick={() => go(i + d)} aria-label={`${label} offer`}
            className={`absolute top-1/2 hidden h-20 w-9 -translate-y-1/2 place-items-center bg-white/90 text-ink shadow hover:bg-white sm:grid ${pos}`}><ChevronIcon /></button>
        ))}
        <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
          {SLIDES.map((s, n) => (
            <button key={s.title} onClick={() => setI(n)} aria-label={`Offer ${n + 1}`} aria-current={n === i}
              className={`h-1.5 rounded-full transition-all ${n === i ? "w-6 bg-white" : "w-1.5 bg-white/50"}`} />
          ))}
        </div>
      </div>
    </section>
  );
}

// "Best of Electronics": a white panel with one row of products that scrolls sideways.
function ProductRow({ id, title, subtitle, link, products }) {
  const { user, wishlist, toggleWishlist } = useAuth();
  const navigate = useNavigate();
  const row = useRef(null);
  if (products.length < 2) return null;
  const scroll = (d) => row.current?.scrollBy({ left: d * row.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <section id={id} className="scroll-mt-20 rounded-lg bg-white shadow-sm" aria-label={title}>
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
        <div>
          <h2 className="text-lg font-medium sm:text-2xl">{title}</h2>
          {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
        </div>
        <Link to={link} className="grid h-9 place-items-center rounded-md bg-brand px-4 text-sm font-medium text-white hover:bg-brand-dark">View all</Link>
      </div>
      <div className="relative">
        <div ref={row} className="flex gap-3 overflow-x-auto scroll-smooth p-3 sm:p-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {products.map((p) => (
            <div key={p.id} className="w-44 shrink-0 sm:w-52">
              <ProductCard p={p}
                heart={(!user || user.role === "customer") && <Heart on={wishlist.includes(p.id)} onClick={async () => (await toggleWishlist(p.id)) || navigate("/login")} />} />
            </div>
          ))}
        </div>
        {products.length > 4 && [["Scroll left", -1, "left-0 rotate-180 rounded-r-md"], ["Scroll right", 1, "right-0 rounded-l-md"]].map(([label, d, pos]) => (
          <button key={label} onClick={() => scroll(d)} aria-label={label}
            className={`absolute top-1/2 hidden h-16 w-8 -translate-y-1/2 place-items-center bg-white text-ink shadow-md hover:bg-slate-50 lg:grid ${pos}`}><ChevronIcon /></button>
        ))}
      </div>
    </section>
  );
}

export default function Home() {
  const [params, setParams] = useSearchParams();
  const { user, wishlist, toggleWishlist } = useAuth();
  const navigate = useNavigate();
  const page = Number(params.get("page") || 1);
  const categories = useLoad("/categories/").data || [];
  const state = useLoad(`/products/?${params}`);
  // update("sort", "price") or update({ min_price: "100", max_price: "" }); an empty value removes the key
  const update = (keyOrMap, value) => {
    const changes = typeof keyOrMap === "string" ? { [keyOrMap]: value } : keyOrMap;
    const next = new URLSearchParams(params);
    for (const [key, v] of Object.entries(changes)) v ? next.set(key, v) : next.delete(key);
    if (!("page" in changes)) next.delete("page");
    setParams(next);
  };
  const clearFilters = () => {
    const next = new URLSearchParams(params);
    ["min_price", "max_price", "min_rating", "in_stock", "page"].forEach((k) => next.delete(k));
    setParams(next);
  };
  const selected = params.get("category") || "";
  const filtered = activeFilters(params) > 0;
  const browsing = params.get("search") || selected || params.get("sort") || page > 1 || filtered;
  const categoryName = categories.find((c) => String(c.id) === selected)?.name;
  useTitle(categoryName || (params.get("search") ? `Search: ${params.get("search")}` : ""));
  const title = params.get("search") ? `Results for "${params.get("search")}"` : categoryName || "Latest products";

  const all = state.data?.results || [];
  const deals = all.filter(bestDeal).sort((x, y) => bestDeal(y).percent - bestDeal(x).percent).slice(0, 12);
  const byCategory = categories
    .map((c) => ({ c, items: all.filter((p) => p.category === c.id).slice(0, 12) }))
    .filter((g) => g.items.length >= 3)
    .slice(0, 3);

  return (
    <div className="-mt-6 space-y-4">
      {!browsing && <CategoryStrip categories={categories} />}
      {!browsing && state.data && <Hero products={all} />}
      <div className="space-y-4">
      {!browsing && <ProductRow id="deals" title="Top deals" subtitle="Biggest savings first" link="/?sort=price" products={deals} />}
      {!browsing && byCategory.map(({ c, items }) => (
        <ProductRow key={c.id} title={`Best of ${c.name}`} link={`/?category=${c.id}`} products={items} />
      ))}
      <div id="products" className="grid scroll-mt-20 items-start gap-3 lg:grid-cols-[16rem_1fr]">
        <Filters params={params} update={update} clear={clearFilters} />
        <div className="min-w-0">
        <Page title={title} state={state} skeleton={<GridSkeleton />}
          actions={
            <select className="input w-auto" value={params.get("sort") || ""} onChange={(e) => update("sort", e.target.value)} aria-label="Sort">
              <option value="">Newest first</option>
              <option value="price">Price: low to high</option>
              <option value="-price">Price: high to low</option>
              <option value="rating">Top rated</option>
            </select>
          }>
          {state.data?.results.length === 0 && (
            <Empty icon={SearchIcon} action={(filtered || params.get("search") || selected) && <button className="btn-light" onClick={() => setParams({})}>Clear search and filters</button>}>
              No products match. Try another word, a wider price range or a different category.
            </Empty>
          )}
          <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 sm:gap-x-4 xl:grid-cols-4">
            {state.data?.results.map((p) => (
              <ProductCard key={p.id} p={p}
                heart={(!user || user.role === "customer") && <Heart on={wishlist.includes(p.id)} onClick={async () => (await toggleWishlist(p.id)) || navigate("/login")} />} />
            ))}
          </div>
          <Pager data={state.data} page={page} setPage={(n) => update("page", String(n))} />
        </Page>
        </div>
      </div>
      </div>
    </div>
  );
}
