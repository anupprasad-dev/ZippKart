import { Link } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { AccountShell } from "./Account.jsx";
import { Empty, Heart, Page, ProductCard, useLoad } from "../components/ui.jsx";

export default function Wishlist() {
  const state = useLoad("/wishlist/");
  const { wishlist, toggleWishlist } = useAuth();
  // keep items on screen until the page reloads, so a mistaken click can be undone
  return (
    <AccountShell>
    <Page title="My Wishlist" state={state}>
      {state.data?.length === 0 && <Empty>Nothing here yet. Tap the heart on a product to save it. <Link to="/" className="font-semibold text-brand">Browse</Link></Empty>}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
        {state.data?.map((p) => (
          <ProductCard key={p.id} p={p} heart={<Heart on={wishlist.includes(p.id)} onClick={() => toggleWishlist(p.id)} />} />
        ))}
      </div>
    </Page>
    </AccountShell>
  );
}
