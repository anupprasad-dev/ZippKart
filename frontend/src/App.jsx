import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth.jsx";
import { DashLayout, StoreLayout } from "./components/Layout.jsx";
import { AdminCategories, AdminCommission, AdminCoupons, AdminDashboard, AdminDelivery, AdminOrders, AdminProducts, AdminRefunds, AdminReviews, AdminUsers } from "./pages/Admin.jsx";
import { Login, Register } from "./pages/AuthPages.jsx";
import Cart from "./pages/Cart.jsx";
import Delivery from "./pages/Delivery.jsx";
import Checkout from "./pages/Checkout.jsx";
import Home from "./pages/Home.jsx";
import Orders from "./pages/Orders.jsx";
import ProductPage from "./pages/ProductPage.jsx";
import Wishlist from "./pages/Wishlist.jsx";
import { SellerCoupons, SellerEarnings, SellerOrders, SellerProducts } from "./pages/Seller.jsx";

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

const SHOP_ROUTES = [["/cart", "customer", <Cart />], ["/wishlist", "customer", <Wishlist />], ["/checkout", "customer", <Checkout />], ["/orders", "customer", <Orders />]];
const DASH_ROUTES = [
  ["/seller/products", "seller", <SellerProducts />], ["/seller/orders", "seller", <SellerOrders />], ["/seller/coupons", "seller", <SellerCoupons />], ["/seller/earnings", "seller", <SellerEarnings />],
  ["/admin", "admin", <AdminDashboard />], ["/admin/users", "admin", <AdminUsers />], ["/admin/categories", "admin", <AdminCategories />],
  ["/admin/products", "admin", <AdminProducts />], ["/admin/commission", "admin", <AdminCommission />], ["/admin/delivery", "admin", <AdminDelivery />],
  ["/delivery", "delivery", <Delivery />], ["/admin/coupons", "admin", <AdminCoupons />], ["/admin/reviews", "admin", <AdminReviews />],
  ["/admin/orders", "admin", <AdminOrders />], ["/admin/refunds", "admin", <AdminRefunds />],
];
const guarded = ([path, role, page]) => <Route key={path} path={path} element={<Only role={role}>{page}</Only>} />;

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route element={<StoreLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/product/:id" element={<ProductPage />} />
        {SHOP_ROUTES.map(guarded)}
      </Route>
      <Route element={<DashLayout />}>{DASH_ROUTES.map(guarded)}</Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
