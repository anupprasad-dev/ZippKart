import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { Empty, Heart, Image, money, Page, Pager, Stars, useLoad } from "../components/ui.jsx";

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

  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {[{ id: "", name: "All" }, ...categories].map((c) => (
          <button key={c.id} onClick={() => update("category", String(c.id))}
            className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium ${selected === String(c.id) ? "bg-brand text-white" : "bg-white"}`}>
            {c.name}
          </button>
        ))}
      </div>
      <Page title={params.get("search") ? `Results for "${params.get("search")}"` : "Products"} state={state}
        actions={
          <select className="input w-auto" value={params.get("sort") || ""} onChange={(e) => update("sort", e.target.value)} aria-label="Sort">
            <option value="">Newest first</option>
            <option value="price">Price: low to high</option>
            <option value="-price">Price: high to low</option>
            <option value="rating">Top rated</option>
          </select>
        }>
        {state.data?.results.length === 0 && <Empty>No products found.</Empty>}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {state.data?.results.map((p) => (
            <div key={p.id} className="card relative p-3 transition hover:shadow-md">
              {(!user || user.role === "customer") && (
                <div className="absolute right-4 top-4 z-[1]">
                  <Heart on={wishlist.includes(p.id)} onClick={async () => (await toggleWishlist(p.id)) || navigate("/login")} />
                </div>
              )}
              <Link to={`/product/${p.id}`}>
              <Image src={p.image_url} alt={p.name} className="h-40 w-full rounded-lg" />
              <h2 className="mt-2 line-clamp-2 text-sm font-semibold">{p.name}</h2>
              <p className="text-xs text-slate-500">{p.shop_name}</p>
              <Stars value={p.avg_rating} count={p.review_count} />
              <p className="mt-1 font-bold">
                {p.variants.length ? money(Math.min(...p.variants.map((v) => Number(v.price)))) : "Unavailable"}
              </p>
              {p.variants.every((v) => v.stock === 0) && <p className="text-xs font-semibold text-red-600">Out of stock</p>}
              </Link>
            </div>
          ))}
        </div>
        <Pager data={state.data} page={page} setPage={(n) => update("page", String(n))} />
      </Page>
    </div>
  );
}
