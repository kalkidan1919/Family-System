from django.contrib import admin
from apps.accounts.models import User

@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = ('email', 'full_name', 'status', 'is_staff', 'is_superuser', 'created_at')
    search_fields = ('email', 'full_name')
    list_filter = ('status', 'is_staff', 'is_superuser')
