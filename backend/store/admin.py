from django.contrib import admin

from .models import CashDeposit, Category, CommissionPayment, Coupon, Order, Product, ProductImage, Review, SellerOrder, Variant


class VariantInline(admin.TabularInline):
    model = Variant
    extra = 0


class ImageInline(admin.TabularInline):
    model = ProductImage
    extra = 0


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ["name", "seller", "category", "is_active"]
    inlines = [VariantInline, ImageInline]


admin.site.register([Category, Order, SellerOrder, Review, Coupon, CommissionPayment, CashDeposit])
