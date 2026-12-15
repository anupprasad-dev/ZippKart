from django.contrib import admin

from .models import User


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = ["email", "name", "role", "seller_approved", "is_active"]
    list_filter = ["role", "seller_approved"]
    search_fields = ["email", "name", "shop_name"]
    exclude = ["password"]
