import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { CashIcon, ReturnIcon, StarIcon } from "../components/icons.jsx";
import { Filters, activeFilters } from "../components/Filters.jsx";
import { bestDeal, Empty, GridSkeleton, Heart, Image, Page, Pager, priceFrom, ProductCard, useLoad } from "../components/ui.jsx";
import { SearchIcon } from "../components/icons.jsx";
import { useTitle } from "../lib/site.js";

// A white panel with a title bar and a "view all" link: the building block of the marketplace home page.
function Panel({ title, link, children, className = "" }) {
  return (
    <section className={`overflow-hidden rounded-lg border border-slate-200 bg-white ${className}`} aria-label={title}>
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <h2 className="text-lg font-extrabold sm:text-xl">{title}</h2>
        {link}
      </div>
      <div className="p-3 sm:p-4">{children}</div>
    </section>
  );
}

const PERKS = [
  [CashIcon, "Cash on delivery", "Pay when it reaches you"],
  [ReturnIcon, "7-day returns", "Refund paid back to you"],
  [StarIcon, "Real reviews", "Only from buyers"],
];

// Top of the page: one big banner with the newest products, and two small tiles beside it.
function Hero({ products }) {
  const { user } = useAuth();
  const shots = products.filter((p) => p.image_url).slice(0, 4);
  return (
    <section className="grid gap-3 lg:grid-cols-[1fr_17rem]">
      <div className="relative overflow-hidden rounded-lg bg-gradient-to-br from-brand to-[#064d35] p-6 text-white sm:p-8">
        <div className="relative z-[1] max-w-xl space-y-4">
          <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl lg:text-[2.6rem]">Independent sellers. One cart. Pay at your door.</h1>
          <p className="max-w-md text-white/85">Buy from small shops across India and pay in cash when your order arrives.</p>
          <div className="flex flex-wrap gap-3">
            <a href="#products" className="btn-accent px-6 py-2.5 text-base">Shop now</a>
            {!user && <Link to="/register" className="inline-flex items-center rounded-full border border-white/60 px-6 py-2.5 text-base font-semibold text-white hover:bg-white/10">Sell on Zippkart</Link>}
          </div>
        </div>
        {shots.length > 0 && (
          <div className="relative z-[1] mt-6 grid grid-cols-4 gap-2 sm:gap-3 lg:max-w-xl">
            {shots.map((p) => (
              <Link key={p.id} to={`/product/${p.id}`} className="block overflow-hidden rounded-lg bg-white text-ink">
                <Image src={p.image_url} alt={p.name} className="aspect-square w-full bg-slate-100 object-cover" />
                <p className="truncate px-2 py-1.5 text-xs font-bold">{priceFrom(p)}</p>
              </Link>
            ))}
          </div>
        )}
        <span aria-hidden="true" className="absolute -right-16 -top-16 size-64 rounded-full bg-white/10" />
        <span aria-hidden="true" className="absolute -bottom-24 right-24 size-72 rounded-full bg-white/5" />
      </div>
      <ul className="grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-1">
        {PERKS.map(([Icon, title, text]) => (
          <li key={title} className="flex flex-col items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-center lg:flex-row lg:gap-3 lg:p-4 lg:text-left">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft text-brand"><Icon /></span>
            <span className="leading-snug"><b className="block text-sm lg:text-base">{title}</b><span className="hidden text-sm text-slate-500 lg:inline">{text}</span></span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// One row of round category buttons, like the strip at the top of a grocery or fashion app.
const TINT = ["bg-emerald-100 text-emerald-800", "bg-amber-100 text-amber-800", "bg-sky-100 text-sky-800", "bg-rose-100 text-rose-800", "bg-indigo-100 text-indigo-800", "bg-teal-100 text-teal-800"];

function FeaturedCategories({ categories }) {
  const featured = [...categories.filter((c) => c.is_featured), ...categories.filter((c) => !c.is_featured)].slice(0, 10);
  if (!featured.length) return null;
  return (
    <nav aria-label="Shop by category" className="rounded-lg border border-slate-200 bg-white px-2 py-3 sm:px-4">
      <ul className="flex gap-2 overflow-x-auto sm:justify-between sm:gap-4">
        {featured.map((c, i) => (
          <li key={c.id} className="shrink-0">
            <Link to={`/?category=${c.id}`} className="group flex w-20 flex-col items-center gap-1.5 text-center sm:w-24">
              <span aria-hidden="true" className={`grid size-14 place-items-center rounded-full font-display text-xl font-extrabold transition group-hover:scale-110 sm:size-16 ${TINT[i % TINT.length]}`}>{c.name[0]}</span>
              <span className="line-clamp-1 text-xs font-semibold group-hover:text-brand sm:text-sm">{c.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// Products that have a printed price above the selling price, biggest saving first.
function TopDeals({ products }) {
  const { user, wishlist, toggleWishlist } = useAuth();
  const navigate = useNavigate();
  const deals = products.filter(bestDeal).sort((a, b) => bestDeal(b).percent - bestDeal(a).percent).slice(0, 5);
  if (deals.length < 2) return null;
  return (
    <Panel title="Top deals" link={<a href="#products" className="btn px-4 py-1.5">View all</a>}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {deals.map((p) => (
          <ProductCard key={p.id} p={p}
            heart={(!user || user.role === "customer") && <Heart on={wishlist.includes(p.id)} onClick={async () => (await toggleWishlist(p.id)) || navigate("/login")} />} />
        ))}
      </div>
    </Panel>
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
    <div className="space-y-4">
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
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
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
