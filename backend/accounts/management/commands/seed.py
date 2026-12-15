from django.core.management.base import BaseCommand

from store.models import Category

CATEGORIES = ["Mobiles", "Electronics", "Fashion", "Home & Kitchen", "Beauty", "Books", "Toys", "Grocery"]


class Command(BaseCommand):
    help = "Add starter categories"

    def handle(self, *args, **options):
        for name in CATEGORIES:
            Category.objects.get_or_create(name=name)
        self.stdout.write(self.style.SUCCESS("Categories ready"))
