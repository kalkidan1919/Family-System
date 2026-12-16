from django.urls import path
from apps.accounts.views import (
    RegisterView, LoginView, RefreshTokenView, LogoutView,
    VerifyEmailView, ResendVerificationEmailView,
    GoogleOAuthUrlView, GoogleOAuthCallbackView,
    PasswordResetRequestView, PasswordResetConfirmView,
    CurrentUserView, ChangePasswordView,
    UserSessionListView, UserSessionRevokeView, UserSessionRevokeOthersView,
    UserAvatarUploadView, UserAvatarServeView,
)

urlpatterns = [
    path('register', RegisterView.as_view(), name='auth-register'),
    path('login', LoginView.as_view(), name='auth-login'),
    path('refresh', RefreshTokenView.as_view(), name='auth-refresh'),
    path('logout', LogoutView.as_view(), name='auth-logout'),
    path('verify-email', VerifyEmailView.as_view(), name='auth-verify-email'),
    path('verify-email/resend', ResendVerificationEmailView.as_view(), name='auth-verify-email-resend'),
    path('google/url', GoogleOAuthUrlView.as_view(), name='auth-google-url'),
    path('google/callback', GoogleOAuthCallbackView.as_view(), name='auth-google-callback'),
    path('password-reset/request', PasswordResetRequestView.as_view(), name='auth-reset-request'),
    path('password-reset/confirm', PasswordResetConfirmView.as_view(), name='auth-reset-confirm'),
    path('password/change', ChangePasswordView.as_view(), name='auth-password-change'),
    path('me', CurrentUserView.as_view(), name='auth-me'),
    path('me/avatar', UserAvatarUploadView.as_view(), name='auth-me-avatar'),
    path('avatar/<uuid:user_id>/', UserAvatarServeView.as_view(), name='auth-avatar-serve'),
    path('sessions', UserSessionListView.as_view(), name='auth-sessions'),
    path('sessions/revoke-others', UserSessionRevokeOthersView.as_view(), name='auth-sessions-revoke-others'),
    path('sessions/<uuid:session_id>', UserSessionRevokeView.as_view(), name='auth-session-revoke'),
]
