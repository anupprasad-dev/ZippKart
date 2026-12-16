from django.contrib import admin

from .models import CashDeposit, Category, CommissionPayment, Coupon, Order, Product, Review, SellerOrder, Variant


class VariantInline(admin.TabularInline):
    model = Variant
    extra = 0


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ["name", "seller", "category", "is_active"]
    inlines = [VariantInline]


admin.site.register([Category, Order, SellerOrder, Review, Coupon, CommissionPayment, CashDeposit])
