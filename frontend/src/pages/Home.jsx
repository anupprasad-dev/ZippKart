import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { CashIcon, ReturnIcon, StarIcon } from "../components/icons.jsx";
import { Empty, Heart, Image, Page, Pager, priceFrom, ProductCard, useLoad } from "../components/ui.jsx";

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

export default function Home() {
  const [params, setParams] = useSearchParams();
  const { user, wishlist, toggleWishlist } = useAuth();
  const navigate = useNavigate();
  const page = Number(params.get("page") || 1);
  const categories = useLoad("/categories/").data || [];
  const state = useLoad(`/products/?${params}`);
  const update = (key, value) => {
    const next = new URLSearchParams(params);
    value ? next.set(key, value) : next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next);
  };
  const selected = params.get("category") || "";
  const browsing = params.get("search") || selected || params.get("sort") || page > 1;
  const categoryName = categories.find((c) => String(c.id) === selected)?.name;
  const title = params.get("search") ? `Results for "${params.get("search")}"` : categoryName || "Latest products";

  return (
    <div className="space-y-8">
      {!browsing && state.data && <Hero products={state.data.results} />}
      <div id="products" className="scroll-mt-32 space-y-4">
        <Page title={title} state={state}
          actions={
            <select className="input w-auto" value={params.get("sort") || ""} onChange={(e) => update("sort", e.target.value)} aria-label="Sort">
              <option value="">Newest first</option>
              <option value="price">Price: low to high</option>
              <option value="-price">Price: high to low</option>
              <option value="rating">Top rated</option>
            </select>
          }>
          {state.data?.results.length === 0 && <Empty>No products found. Try another word or pick a different category.</Empty>}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {state.data?.results.map((p) => (
              <ProductCard key={p.id} p={p}
                heart={(!user || user.role === "customer") && <Heart on={wishlist.includes(p.id)} onClick={async () => (await toggleWishlist(p.id)) || navigate("/login")} />} />
            ))}
          </div>
          <Pager data={state.data} page={page} setPage={(n) => update("page", String(n))} />
        </Page>
      </div>
    </div>
  );
}
