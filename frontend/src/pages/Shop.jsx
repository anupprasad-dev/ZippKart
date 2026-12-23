import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { Empty, GridSkeleton, Heart, Page, Pager, ProductCard, Stars, useLoad } from "../components/ui.jsx";
import { useTitle } from "../lib/site.js";

// The public page of one seller: who they are, their rating, and everything they sell.
export default function Shop() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { user, wishlist, toggleWishlist } = useAuth();
  const navigate = useNavigate();
  const page = Number(params.get("page") || 1);
  const shop = useLoad(`/shops/${id}/`);
  const products = useLoad(`/products/?seller=${id}&page=${page}`);
  const s = shop.data;
  useTitle(s?.shop_name, s ? `Shop ${s.shop_name} on Zippkart. ${s.shop_description}` : undefined);

  if (shop.error) {
    return (
      <div className="mx-auto max-w-md space-y-4 py-12 text-center">
        <h1 className="text-2xl font-bold">This shop is not available</h1>
        <p className="text-slate-600">The link may be wrong, or the shop is not open for customers.</p>
        <Link to="/" className="btn">Go to the shop</Link>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      {s && (
        <header className="flex flex-wrap items-center gap-4 rounded-3xl bg-brand-soft p-6 sm:p-8">
          <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-brand font-display text-3xl font-extrabold text-white" aria-hidden="true">{s.shop_name[0]?.toUpperCase()}</span>
          <div className="min-w-0 flex-1 space-y-1">
            <h1 className="text-3xl font-extrabold">{s.shop_name}</h1>
            {s.shop_description && <p className="max-w-2xl text-slate-700">{s.shop_description}</p>}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
              <Stars value={s.avg_rating ? Number(s.avg_rating).toFixed(1) : 0} count={s.review_count} />
              <span>{s.product_count} {s.product_count === 1 ? "product" : "products"}</span>
            </div>
          </div>
        </header>
      )}
      <Page title="Products from this shop" state={products} skeleton={<GridSkeleton />}>
        {products.data?.results.length === 0 && <Empty>This shop has no products on sale right now.</Empty>}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
          {products.data?.results.map((p) => (
            <ProductCard key={p.id} p={p}
              heart={(!user || user.role === "customer") && <Heart on={wishlist.includes(p.id)} onClick={async () => (await toggleWishlist(p.id)) || navigate("/login")} />} />
          ))}
        </div>
        <Pager data={products.data} page={page} setPage={(n) => setParams({ page: String(n) })} />
      </Page>
    </div>
  );
}
