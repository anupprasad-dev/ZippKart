import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { CashIcon, ReturnIcon, StarIcon } from "../components/icons.jsx";
import { Filters, activeFilters } from "../components/Filters.jsx";
import { bestDeal, Empty, GridSkeleton, Heart, Image, Page, Pager, priceFrom, ProductCard, useLoad } from "../components/ui.jsx";
import { SearchIcon } from "../components/icons.jsx";
import { useTitle } from "../lib/site.js";

const PERKS = [
  [CashIcon, "Cash on delivery", "Pay when it reaches you"],
  [ReturnIcon, "7-day returns", "Refund paid back to you"],
  [StarIcon, "Real reviews", "Only from buyers"],
];

// Hero: the shop's own newest products, hung like price tags.
function Hero({ products }) {
  const { user } = useAuth();
  const tags = products.filter((p) => p.image_url).slice(0, 4);
  const tilt = ["sm:-rotate-3", "sm:rotate-2", "sm:rotate-3", "sm:-rotate-2"];
  return (
    <section className="grid items-center gap-8 overflow-hidden rounded-3xl bg-brand-soft px-6 py-8 sm:px-10 lg:grid-cols-[1.1fr_1fr] lg:py-10">
      <div className="space-y-6">
        <h1 className="max-w-xl text-4xl font-extrabold leading-[1.05] sm:text-5xl lg:text-6xl">Independent sellers. One cart. Pay at your door.</h1>
        <p className="max-w-md text-lg text-slate-600">Buy from small shops across India and pay in cash when your order arrives.</p>
        <div className="flex flex-wrap gap-3">
          <a href="#products" className="btn px-6 py-3 text-base">Start shopping</a>
          {!user && <Link to="/register" className="btn-light px-6 py-3 text-base">Sell on Zippkart</Link>}
        </div>
        <ul className="grid max-w-lg gap-3 pt-2 sm:grid-cols-3">
          {PERKS.map(([Icon, title, text]) => (
            <li key={title} className="flex items-start gap-2.5">
              <Icon className="mt-0.5 shrink-0 text-brand" />
              <span className="text-sm leading-snug"><b className="block">{title}</b><span className="text-slate-600">{text}</span></span>
            </li>
          ))}
        </ul>
      </div>
      {tags.length > 0 && (
        <div className="grid grid-cols-2 gap-4 sm:gap-5">
          {tags.map((p, i) => (
            <Link key={p.id} to={`/product/${p.id}`} className={`relative block rounded-2xl bg-white p-2.5 pt-6 shadow-[0_10px_30px_-12px_rgba(61,23,173,0.45)] sm:p-3 sm:pt-7 ${tilt[i]} ${i % 2 ? "sm:mt-6" : ""} ${i > 1 ? "hidden sm:block" : ""}`}>
              <span className="absolute left-1/2 top-2 size-3 -translate-x-1/2 rounded-full border-2 border-slate-300 bg-brand-soft" aria-hidden="true" />
              <Image src={p.image_url} alt={p.name} className="aspect-[5/4] w-full rounded-xl bg-slate-50" />
              <p className="mt-2 truncate text-sm font-semibold">{p.name}</p>
              <p className="font-display font-extrabold text-brand">{priceFrom(p)}</p>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

// Big category tiles chosen by the admin ("Show on home page" on the Categories page).
// Full class names on purpose: Tailwind only keeps classes it can find as whole words.
const TILE = ["bg-brand-soft text-brand", "bg-amber-100 text-amber-900", "bg-emerald-100 text-emerald-900", "bg-rose-100 text-rose-900"];

function FeaturedCategories({ categories }) {
  // The admin's picks come first; other categories fill the grid up to eight tiles.
  const featured = [...categories.filter((c) => c.is_featured), ...categories.filter((c) => !c.is_featured)].slice(0, 8);
  if (!featured.length) return null;
  return (
    <section aria-label="Shop by category" className="space-y-3">
      <h2 className="text-xl font-bold sm:text-2xl">Shop by category</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {featured.map((c, i) => (
          <Link key={c.id} to={`/?category=${c.id}`}
            className={`group flex min-h-28 flex-col justify-between rounded-2xl p-4 font-display text-lg font-extrabold leading-tight transition-transform hover:-translate-y-0.5 ${TILE[i % TILE.length]}`}>
            <span aria-hidden="true" className="grid size-10 place-items-center rounded-xl bg-white/70 text-xl">{c.name[0]}</span>
            <span className="flex items-end justify-between gap-2"><span>{c.name}</span><span aria-hidden="true">›</span></span>
          </Link>
        ))}
      </div>
    </section>
  );
}

// Products that have a printed price above the selling price, biggest saving first.
function TopDeals({ products }) {
  const { user, wishlist, toggleWishlist } = useAuth();
  const navigate = useNavigate();
  const deals = products.filter(bestDeal).sort((a, b) => bestDeal(b).percent - bestDeal(a).percent).slice(0, 4);
  if (deals.length < 2) return null;
  return (
    <section aria-label="Top deals" className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <h2 className="text-xl font-bold sm:text-2xl">Top deals</h2>
        <a href="#products" className="text-sm font-semibold text-brand hover:underline">See all products</a>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
        {deals.map((p) => (
          <ProductCard key={p.id} p={p}
            heart={(!user || user.role === "customer") && <Heart on={wishlist.includes(p.id)} onClick={async () => (await toggleWishlist(p.id)) || navigate("/login")} />} />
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

  return (
    <div className="space-y-8">
      {!browsing && state.data && <Hero products={state.data.results} />}
      {!browsing && <FeaturedCategories categories={categories} />}
      {!browsing && state.data && <TopDeals products={state.data.results} />}
      <div id="products" className="grid scroll-mt-32 items-start gap-6 lg:grid-cols-[14.5rem_1fr]">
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
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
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
  );
}
