import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { useAuth } from "./auth.jsx";
import { TopLoader } from "./components/Loading.jsx";
import { DashLayout, StoreLayout } from "./components/Layout.jsx";
const admin = (name) => lazy(() => import("./pages/Admin.jsx").then((m) => ({ default: m[name] })));
const [AdminBanner, AdminCategories, AdminCommission, AdminCoupons, AdminDashboard, AdminDelivery, AdminOrders, AdminProducts, AdminRefunds, AdminReviews, AdminUsers] =
  ["AdminBanner", "AdminCategories", "AdminCommission", "AdminCoupons", "AdminDashboard", "AdminDelivery", "AdminOrders", "AdminProducts", "AdminRefunds", "AdminReviews", "AdminUsers"].map(admin);
const Cart = lazy(() => import("./pages/Cart.jsx"));
const Delivery = lazy(() => import("./pages/Delivery.jsx"));
const Checkout = lazy(() => import("./pages/Checkout.jsx"));
import Home from "./pages/Home.jsx";
const Account = lazy(() => import("./pages/Account.jsx"));
const Orders = lazy(() => import("./pages/MyOrders.jsx"));
const OrderDetails = lazy(() => import("./pages/MyOrders.jsx").then((m) => ({ default: m.OrderDetails })));
const ProductPage = lazy(() => import("./pages/ProductPage.jsx"));
const Wishlist = lazy(() => import("./pages/Wishlist.jsx"));
const Invoice = lazy(() => import("./pages/Invoice.jsx"));
const info = (name) => lazy(() => import("./pages/Info.jsx").then((m) => ({ default: m[name] })));
const [About, Help, Privacy, Returns, Terms] = ["About", "Help", "Privacy", "Returns", "Terms"].map(info);
const NotFound = lazy(() => import("./pages/NotFound.jsx"));
const Shop = lazy(() => import("./pages/Shop.jsx"));
const seller = (name) => lazy(() => import("./pages/Seller.jsx").then((m) => ({ default: m[name] })));
const [SellerCoupons, SellerEarnings, SellerOrders, SellerProducts, SellerQuestions, SellerShop] =
  ["SellerCoupons", "SellerEarnings", "SellerOrders", "SellerProducts", "SellerQuestions", "SellerShop"].map(seller);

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

const SHOP_ROUTES = [["/cart", "customer", <Cart />], ["/wishlist", "customer", <Wishlist />], ["/checkout", "customer", <Checkout />], ["/orders", "customer", <Orders />], ["/orders/:partId", "customer", <OrderDetails />], ["/account/*", "customer", <Account />], ["/orders/:partId/invoice", "customer", <Invoice />]];
const DASH_ROUTES = [
  ["/seller/products", "seller", <SellerProducts />], ["/seller/orders", "seller", <SellerOrders />], ["/seller/coupons", "seller", <SellerCoupons />], ["/seller/earnings", "seller", <SellerEarnings />], ["/seller/shop", "seller", <SellerShop />], ["/seller/questions", "seller", <SellerQuestions />],
  ["/admin", "admin", <AdminDashboard />], ["/admin/users", "admin", <AdminUsers />], ["/admin/categories", "admin", <AdminCategories />],
  ["/admin/products", "admin", <AdminProducts />], ["/admin/commission", "admin", <AdminCommission />], ["/admin/delivery", "admin", <AdminDelivery />],
  ["/delivery", "delivery", <Delivery />], ["/admin/coupons", "admin", <AdminCoupons />], ["/admin/reviews", "admin", <AdminReviews />],
  ["/admin/orders", "admin", <AdminOrders />], ["/admin/refunds", "admin", <AdminRefunds />], ["/admin/banners", "admin", <AdminBanner />],
];
const guarded = ([path, role, page]) => <Route key={path} path={path} element={<Only role={role}>{page}</Only>} />;

// Download the other pages quietly once the first one is on screen, so a click on any menu opens at once.
const LATER = [() => import("./pages/Cart.jsx"), () => import("./pages/Checkout.jsx"), () => import("./pages/ProductPage.jsx"), () => import("./pages/Wishlist.jsx"),
  () => import("./pages/MyOrders.jsx"), () => import("./pages/Account.jsx"), () => import("./pages/Info.jsx"), () => import("./pages/Shop.jsx"),
  () => import("./pages/Seller.jsx"), () => import("./pages/Admin.jsx"), () => import("./pages/Delivery.jsx")];

export default function App() {
  useEffect(() => {
    const run = () => LATER.forEach((load) => load().catch(() => {}));
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1500));
    const id = idle(run);
    return () => (window.cancelIdleCallback || clearTimeout)(id);
  }, []);
  return (
    <>
    <TopLoader />
    <Suspense fallback={<div className="min-h-screen" aria-busy="true" />}>
    <Routes>
      <Route element={<StoreLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Home />} />
        <Route path="/register" element={<Home />} />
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
    </Suspense>
    </>
  );
}
