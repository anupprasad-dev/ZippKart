import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth.jsx";
import { DashLayout, StoreLayout } from "./components/Layout.jsx";
import { AdminBanner, AdminCategories, AdminCommission, AdminCoupons, AdminDashboard, AdminDelivery, AdminOrders, AdminProducts, AdminRefunds, AdminReviews, AdminUsers } from "./pages/Admin.jsx";
import { Login, Register } from "./pages/AuthPages.jsx";
import Cart from "./pages/Cart.jsx";
import Delivery from "./pages/Delivery.jsx";
import Checkout from "./pages/Checkout.jsx";
import Home from "./pages/Home.jsx";
import Account from "./pages/Account.jsx";
import Orders from "./pages/Orders.jsx";
import ProductPage from "./pages/ProductPage.jsx";
import Wishlist from "./pages/Wishlist.jsx";
import Invoice from "./pages/Invoice.jsx";
import { About, Help, Privacy, Returns, Terms } from "./pages/Info.jsx";
import NotFound from "./pages/NotFound.jsx";
import Shop from "./pages/Shop.jsx";
import { SellerCoupons, SellerEarnings, SellerOrders, SellerProducts, SellerQuestions, SellerShop } from "./pages/Seller.jsx";

// This only controls what is shown. The real permission check is in the Django API.
function Only({ role, children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  if (user.role !== role) return <Navigate to="/" replace />;
  if (role === "seller" && !user.seller_approved)
    return <p className="card text-center">Your seller account is waiting for admin approval. Refresh this page after approval.</p>;
  return children;
}

const SHOP_ROUTES = [["/cart", "customer", <Cart />], ["/wishlist", "customer", <Wishlist />], ["/checkout", "customer", <Checkout />], ["/orders", "customer", <Orders />], ["/account/*", "customer", <Account />], ["/orders/:partId/invoice", "customer", <Invoice />]];
const DASH_ROUTES = [
  ["/seller/products", "seller", <SellerProducts />], ["/seller/orders", "seller", <SellerOrders />], ["/seller/coupons", "seller", <SellerCoupons />], ["/seller/earnings", "seller", <SellerEarnings />], ["/seller/shop", "seller", <SellerShop />], ["/seller/questions", "seller", <SellerQuestions />],
  ["/admin", "admin", <AdminDashboard />], ["/admin/users", "admin", <AdminUsers />], ["/admin/categories", "admin", <AdminCategories />],
  ["/admin/products", "admin", <AdminProducts />], ["/admin/commission", "admin", <AdminCommission />], ["/admin/delivery", "admin", <AdminDelivery />],
  ["/delivery", "delivery", <Delivery />], ["/admin/coupons", "admin", <AdminCoupons />], ["/admin/reviews", "admin", <AdminReviews />],
  ["/admin/orders", "admin", <AdminOrders />], ["/admin/refunds", "admin", <AdminRefunds />], ["/admin/banners", "admin", <AdminBanner />],
];
const guarded = ([path, role, page]) => <Route key={path} path={path} element={<Only role={role}>{page}</Only>} />;

// Shown only when a request takes longer than 4 seconds, which happens when the free server wakes from sleep.
function SlowServerNotice() {
  const [pending, setPending] = useState(0);
  useEffect(() => {
    const on = (e) => setPending((n) => Math.max(0, n + (e.detail ? 1 : -1)));
    window.addEventListener("zk-slow", on);
    return () => window.removeEventListener("zk-slow", on);
  }, []);
  if (!pending) return null;
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-50 bg-amber-100 px-4 py-2 text-center text-sm font-semibold text-amber-900 shadow">
      The server is waking up. This can take up to a minute the first time. Please wait.
    </div>
  );
}

export default function App() {
  return (
    <>
    <SlowServerNotice />
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route element={<StoreLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/product/:id" element={<ProductPage />} />
        <Route path="/shop/:id" element={<Shop />} />
        <Route path="/about" element={<About />} />
        <Route path="/help" element={<Help />} />
        <Route path="/returns" element={<Returns />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/privacy" element={<Privacy />} />
        {SHOP_ROUTES.map(guarded)}
      </Route>
      <Route element={<DashLayout />}>{DASH_ROUTES.map(guarded)}</Route>
      <Route element={<StoreLayout />}><Route path="*" element={<NotFound />} /></Route>
    </Routes>
    </>
  );
}
