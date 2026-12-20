import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth.jsx";
import Navbar from "./components/Navbar.jsx";
import { AdminCategories, AdminCommission, AdminCoupons, AdminDashboard, AdminDelivery, AdminOrders, AdminProducts, AdminRefunds, AdminReviews, AdminUsers } from "./pages/Admin.jsx";
import { Login, Register } from "./pages/AuthPages.jsx";
import Cart from "./pages/Cart.jsx";
import Delivery from "./pages/Delivery.jsx";
import Checkout from "./pages/Checkout.jsx";
import Home from "./pages/Home.jsx";
import Orders from "./pages/Orders.jsx";
import ProductPage from "./pages/ProductPage.jsx";
import Wishlist from "./pages/Wishlist.jsx";
import { SellerEarnings, SellerOrders, SellerProducts } from "./pages/Seller.jsx";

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

export default function App() {
  const { search } = useLocation();
  const routes = [
    ["/cart", "customer", <Cart />], ["/wishlist", "customer", <Wishlist />], ["/checkout", "customer", <Checkout />], ["/orders", "customer", <Orders />],
    ["/seller/products", "seller", <SellerProducts />], ["/seller/orders", "seller", <SellerOrders />], ["/seller/earnings", "seller", <SellerEarnings />],
    ["/admin", "admin", <AdminDashboard />], ["/admin/users", "admin", <AdminUsers />],
    ["/admin/categories", "admin", <AdminCategories />], ["/admin/products", "admin", <AdminProducts />], ["/admin/commission", "admin", <AdminCommission />], ["/admin/delivery", "admin", <AdminDelivery />],
    ["/delivery", "delivery", <Delivery />], ["/admin/coupons", "admin", <AdminCoupons />], ["/admin/reviews", "admin", <AdminReviews />],
    ["/admin/orders", "admin", <AdminOrders />], ["/admin/refunds", "admin", <AdminRefunds />],
  ];
  return (
    <>
      <Navbar key={search} />
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/product/:id" element={<ProductPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          {routes.map(([path, role, page]) => (
            <Route key={path} path={path} element={<Only role={role}>{page}</Only>} />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  );
}
