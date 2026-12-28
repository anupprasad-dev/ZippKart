from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from rest_framework import serializers

from .models import User


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "email", "name", "phone", "role", "shop_name", "seller_approved"]


class RegisterSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)
    # admin role is never accepted from the public API
    role = serializers.ChoiceField(choices=["customer", "seller"], default="customer")
    shop_name = serializers.CharField(max_length=100, required=False, allow_blank=True)

    def validate_email(self, value):
        value = value.strip().lower()
        if User.objects.filter(email=value).exists():
            raise serializers.ValidationError("This email is already registered.")
        return value

    def validate(self, data):
        if data["role"] == "seller" and not data.get("shop_name"):
            raise serializers.ValidationError({"shop_name": "Shop name is required for sellers."})
        try:
            validate_password(data["password"], User(email=data["email"], name=data["name"]))
        except ValidationError as e:
            raise serializers.ValidationError({"password": e.messages}) from None
        return data

    def create(self, data):
        return User.objects.create_user(**data)


class ProfileSerializer(serializers.ModelSerializer):
    """Edit your own name, mobile and email. A new email needs the current password."""

    phone = serializers.RegexField(r"^[6-9]\d{9}$", required=False, allow_blank=True,
                                   error_messages={"invalid": "Enter a 10 digit mobile number."})
    current_password = serializers.CharField(write_only=True, required=False, allow_blank=True)

    class Meta:
        model = User
        fields = ["id", "email", "name", "phone", "role", "shop_name", "seller_approved", "current_password"]
        read_only_fields = ["id", "role", "shop_name", "seller_approved"]

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Enter your name.")
        return value

    def validate_email(self, value):
        value = value.strip().lower()
        if User.objects.filter(email=value).exclude(pk=self.instance.pk).exists():
            raise serializers.ValidationError("This email is already registered.")
        return value

    def validate(self, data):
        email = data.get("email")
        if email and email != self.instance.email and not self.instance.check_password(data.get("current_password", "")):
            raise serializers.ValidationError({"current_password": "Enter your current password to change your email."})
        return data

    def update(self, instance, data):
        data.pop("current_password", None)
        return super().update(instance, data)


class PasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True)

    def validate(self, data):
        user = self.context["request"].user
        if not user.check_password(data["current_password"]):
            raise serializers.ValidationError({"current_password": "That is not your current password."})
        try:
            validate_password(data["new_password"], user)
        except ValidationError as e:
            raise serializers.ValidationError({"new_password": e.messages}) from None
        return data
