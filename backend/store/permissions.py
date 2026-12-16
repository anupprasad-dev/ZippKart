from rest_framework.permissions import BasePermission


class IsCustomer(BasePermission):
    message = "Only customer accounts can do this."

    def has_permission(self, request, view):
        return request.user.is_authenticated and request.user.role == "customer"


class IsApprovedSeller(BasePermission):
    message = "Your seller account is waiting for admin approval."

    def has_permission(self, request, view):
        u = request.user
        return u.is_authenticated and u.role == "seller" and u.seller_approved


class IsAdminRole(BasePermission):
    def has_permission(self, request, view):
        return request.user.is_authenticated and request.user.role == "admin"


class IsDeliveryPartner(BasePermission):
    def has_permission(self, request, view):
        return request.user.is_authenticated and request.user.role == "delivery"
