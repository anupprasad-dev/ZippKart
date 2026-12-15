import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, tokens } from "./api.js";

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!tokens.get());
  const [cartCount, setCartCount] = useState(0);

  const refreshCart = useCallback(async () => {
    const items = await api("/cart/");
    setCartCount(items.reduce((n, i) => n + i.quantity, 0));
  }, []);

  const loadUser = useCallback(async () => {
    const me = await api("/auth/me/");
    setUser(me);
    if (me.role === "customer") await refreshCart();
    return me;
  }, [refreshCart]);

  const logout = useCallback(() => {
    tokens.clear();
    setUser(null);
    setCartCount(0);
  }, []);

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

  if (loading) return <p className="p-10 text-center">Loading...</p>;
  return (
    <AuthContext.Provider value={{ user, login, logout, loadUser, cartCount, refreshCart }}>
      {children}
    </AuthContext.Provider>
  );
}
