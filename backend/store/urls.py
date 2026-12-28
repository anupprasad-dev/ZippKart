from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("products", views.ProductViewSet, basename="product")
router.register("cart", views.CartViewSet, basename="cart")
router.register("addresses", views.AddressViewSet, basename="address")
router.register("orders", views.OrderViewSet, basename="order")
router.register("seller/products", views.SellerProductViewSet, basename="seller-product")
router.register("seller/orders", views.SellerOrderViewSet, basename="seller-order")
router.register("admin/users", views.AdminUserViewSet, basename="admin-user")
router.register("admin/categories", views.AdminCategoryViewSet, basename="admin-category")
router.register("admin/products", views.AdminProductViewSet, basename="admin-product")
router.register("seller/coupons", views.SellerCouponViewSet, basename="seller-coupon")
router.register("admin/coupons", views.AdminCouponViewSet, basename="admin-coupon")
router.register("admin/commission/payments", views.AdminCommissionPaymentViewSet, basename="admin-commission-payment")
router.register("admin/delivery-partners", views.AdminDeliveryPartnerViewSet, basename="admin-delivery-partner")
router.register("admin/delivery/deposits", views.AdminCashDepositViewSet, basename="admin-cash-deposit")
router.register("admin/refunds", views.AdminRefundViewSet, basename="admin-refund")
router.register("delivery/parts", views.DeliveryPartViewSet, basename="delivery-part")
router.register("admin/reviews", views.AdminReviewViewSet, basename="admin-review")
router.register("seller/questions", views.SellerQuestionViewSet, basename="seller-question")
router.register("admin/banners", views.AdminBannerViewSet, basename="admin-banner")
router.register("admin/orders", views.AdminOrderViewSet, basename="admin-order")

urlpatterns = [
    path("banner/", views.BannerView.as_view()),
    path("shops/<int:pk>/", views.ShopView.as_view()),
    path("seller/profile/", views.SellerProfileView.as_view()),
    path("categories/", views.CategoryList.as_view()),
    path("delivery/summary/", views.DeliverySummary.as_view()),
    path("admin/delivery/", views.AdminDelivery.as_view()),
    path("seller/categories/", views.SellerCategoryList.as_view()),
    path("seller/earnings/", views.SellerEarnings.as_view()),
    path("admin/commission/", views.AdminCommission.as_view()),
    path("coupons/apply/", views.ApplyCouponView.as_view()),
    path("notifications/poll/", views.NotificationsPollView.as_view()),
    path("notifications/", views.NotificationsView.as_view()),
    path("wishlist/", views.WishlistView.as_view()),
    path("reviews/mine/", views.MyReviewsView.as_view()),
    path("wishlist/<int:product_id>/", views.WishlistItemView.as_view()),
    path("seller/upload/", views.UploadView.as_view()),
    path("admin/stats/", views.AdminStats.as_view()),
] + router.urls
