import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, tokens } from "./api.js";
import { ListSkeleton } from "./components/ui.jsx";

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

const WARM = {
  customer: ["/orders/?page=1", "/addresses/"],
  seller: ["/seller/products/?page=1", "/seller/orders/?page=1", "/seller/earnings/", "/seller/profile/", "/seller/questions/?page=1", "/seller/categories/"],
  admin: ["/admin/stats/", "/admin/orders/?page=1", "/admin/products/?page=1", "/admin/categories/", "/admin/commission/", "/admin/delivery-partners/"],
  delivery: ["/delivery/summary/", "/delivery/parts/?page=1"],
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!tokens.get());
  const [cartCount, setCartCount] = useState(0);
  const [wishlist, setWishlist] = useState([]); // product ids

  const refreshCart = useCallback(async () => {
    const items = await api("/cart/");
    setCartCount(items.reduce((n, i) => n + i.quantity, 0));
  }, []);

  const loadUser = useCallback(async () => {
    const me = await api("/auth/me/");
    setUser(me);
    if (me.role === "customer") {
      await refreshCart();
      setWishlist((await api("/wishlist/")).map((p) => p.id));
    }
    // Fetch the first screen of the pages this person will open next, so the menu feels instant.
    (WARM[me.role] || []).forEach((path) => api(path).catch(() => {}));
    return me;
  }, [refreshCart]);

  const logout = useCallback(() => {
    tokens.clear();
    setUser(null);
    setCartCount(0);
    setWishlist([]);
  }, []);

  // returns false if the visitor must log in first
  const toggleWishlist = async (productId) => {
    if (!user) return false;
    if (user.role !== "customer") return true;
    const on = wishlist.includes(productId);
    setWishlist(on ? wishlist.filter((i) => i !== productId) : [...wishlist, productId]); // update screen first
    try {
      await api(`/wishlist/${productId}/`, { method: on ? "DELETE" : "PUT" });
    } catch {
      setWishlist(wishlist); // put it back if the server refused
    }
    return true;
  };

  useEffect(() => {
    if (tokens.get()) loadUser().catch(logout).finally(() => setLoading(false));
    window.addEventListener("zk-logout", logout);
    return () => window.removeEventListener("zk-logout", logout);
  }, [loadUser, logout]);

  const login = async (email, password) => {
    tokens.clear();
    tokens.set(await api("/auth/login/", { method: "POST", body: { email, password } }));
    return loadUser();
  };

  if (loading) return <div className="mx-auto max-w-7xl p-4"><ListSkeleton /></div>;
  return (
    <AuthContext.Provider value={{ user, login, logout, loadUser, cartCount, refreshCart, wishlist, toggleWishlist }}>
      {children}
    </AuthContext.Provider>
  );
}
