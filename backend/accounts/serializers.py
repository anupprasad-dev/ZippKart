from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from rest_framework import serializers

from .models import User


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "email", "name", "role", "shop_name", "seller_approved"]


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
            raise serializers.ValidationError({"password": e.messages})
        return data

    def create(self, data):
        return User.objects.create_user(**data)
