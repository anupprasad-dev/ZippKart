from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.db import models


class UserManager(BaseUserManager):
    def create_user(self, email, password=None, **extra):
        if not email:
            raise ValueError("Email is required")
        user = self.model(email=email.strip().lower(), **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra):
        extra.update(is_staff=True, is_superuser=True, role="admin")
        return self.create_user(email, password, **extra)


class User(AbstractUser):
    class Role(models.TextChoices):
        CUSTOMER = "customer"
        SELLER = "seller"
        ADMIN = "admin"
        DELIVERY = "delivery"  # created by admin only

    username = None
    email = models.EmailField(unique=True)
    name = models.CharField(max_length=100)
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.CUSTOMER)
    shop_name = models.CharField(max_length=100, blank=True)
    seller_approved = models.BooleanField(default=False)
    shop_description = models.CharField(max_length=500, blank=True)
    phone = models.CharField(max_length=10, blank=True)  # the person's own mobile, optional
    gstin = models.CharField(max_length=15, blank=True)  # optional; printed on the seller's invoices

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["name"]
    objects = UserManager()

    def __str__(self):
        return self.email
