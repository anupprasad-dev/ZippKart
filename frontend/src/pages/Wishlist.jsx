import { Link } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { Empty, Heart, Image, money, Page, Stars, StockNote, useLoad } from "../components/ui.jsx";

export default function Wishlist() {
  const state = useLoad("/wishlist/");
  const { wishlist, toggleWishlist } = useAuth();
  // keep items on screen until the page reloads, so a mistaken click can be undone
  return (
    <Page title="My Wishlist" state={state}>
      {state.data?.length === 0 && <Empty>Nothing here yet. Tap the heart on a product to save it. <Link to="/" className="font-semibold text-brand">Browse</Link></Empty>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {state.data?.map((p) => (
          <div key={p.id} className="card relative p-3">
            <div className="absolute right-4 top-4 z-[1]"><Heart on={wishlist.includes(p.id)} onClick={() => toggleWishlist(p.id)} /></div>
            <Link to={`/product/${p.id}`}>
              <Image src={p.image_url} alt={p.name} className="h-40 w-full rounded-lg" />
              <h2 className="mt-2 line-clamp-2 text-sm font-semibold">{p.name}</h2>
              <Stars value={p.avg_rating} count={p.review_count} />
              <p className="mt-1 font-bold">{p.variants.length ? money(Math.min(...p.variants.map((v) => Number(v.price)))) : "Unavailable"}</p>
              <StockNote stock={p.variants.reduce((n, v) => n + v.stock, 0)} />
            </Link>
          </div>
        ))}
      </div>
    </Page>
  );
}
