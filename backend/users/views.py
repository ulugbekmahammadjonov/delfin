from django.contrib.auth import get_user_model
from django.shortcuts import get_object_or_404
from rest_framework import permissions, status
from rest_framework.views import APIView
from rest_framework_simplejwt.serializers import (
    TokenObtainPairSerializer,
    TokenRefreshSerializer,
    TokenVerifySerializer,
)
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import (
    TokenObtainPairView,
    TokenRefreshView,
    TokenVerifyView,
)
from core.responses import api_success, api_error
from .serializers import UserListSerializer, UserCreateSerializer, UserUpdateSerializer

User = get_user_model()


def _is_super_admin(user) -> bool:
    return bool(user and user.is_authenticated and (getattr(user, 'role', '') == 'super_admin' or user.is_superuser))


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token['username'] = user.username
        token['role'] = 'super_admin' if (user.role == 'super_admin' or user.is_superuser) else 'admin'
        full_name = f"{user.first_name} {user.last_name}".strip()
        token['full_name'] = full_name or user.username
        return token


class CustomTokenObtainPairView(TokenObtainPairView):
    serializer_class = CustomTokenObtainPairSerializer
    permission_classes = [permissions.AllowAny]

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return api_success(data=serializer.validated_data)


class CustomTokenRefreshView(TokenRefreshView):
    serializer_class = TokenRefreshSerializer
    permission_classes = [permissions.AllowAny]

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return api_success(data=serializer.validated_data)


class CustomTokenVerifyView(TokenVerifyView):
    serializer_class = TokenVerifySerializer
    permission_classes = [permissions.AllowAny]

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return api_success(data={})


class LogoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        refresh_token = request.data.get('refresh')
        if not refresh_token:
            return api_error(
                message='Validation failed',
                code='invalid',
                errors={'refresh': ['This field is required.']},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        try:
            token = RefreshToken(refresh_token)
            token.blacklist()
        except Exception:
            return api_error(
                message='Invalid or expired refresh token',
                code='invalid',
                errors={'refresh': ['Token is invalid or already blacklisted.']},
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return api_success(data={})


class MeView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return api_success(data=UserListSerializer(request.user).data)

    def patch(self, request):
        if not _is_super_admin(request.user):
            return api_error(
                message="Login va parolni faqat Super Admin o'zgartira oladi",
                code='forbidden',
                status_code=status.HTTP_403_FORBIDDEN,
            )
        serializer = UserUpdateSerializer(
            request.user,
            data=request.data,
            partial=True,
            context={'instance': request.user},
        )
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return api_success(data=UserListSerializer(user).data)


class UserListView(APIView):
    def get(self, request):
        if not _is_super_admin(request.user):
            return api_error(
                message="Foydalanuvchilar ro'yxatini faqat Super Admin ko'ra oladi",
                code='forbidden',
                status_code=status.HTTP_403_FORBIDDEN,
            )
        users = User.objects.all().order_by('-role', 'id')
        return api_success(data=UserListSerializer(users, many=True).data)


class UserCreateView(APIView):
    def post(self, request):
        if not _is_super_admin(request.user):
            return api_error(
                message="Yangi adminni faqat Super Admin yarata oladi",
                code='forbidden',
                status_code=status.HTTP_403_FORBIDDEN,
            )
        serializer = UserCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return api_success(data=UserListSerializer(user).data)


class UserUpdateView(APIView):
    def patch(self, request, pk):
        if not _is_super_admin(request.user):
            return api_error(
                message="Foydalanuvchini faqat Super Admin tahrirlay oladi",
                code='forbidden',
                status_code=status.HTTP_403_FORBIDDEN,
            )
        target = get_object_or_404(User, pk=pk)
        serializer = UserUpdateSerializer(
            target,
            data=request.data,
            partial=True,
            context={'instance': target},
        )
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return api_success(data=UserListSerializer(user).data)


class UserDeleteView(APIView):
    def delete(self, request, pk):
        if not _is_super_admin(request.user):
            return api_error(
                message="Foydalanuvchini faqat Super Admin o'chira oladi",
                code='forbidden',
                status_code=status.HTTP_403_FORBIDDEN,
            )
        target = get_object_or_404(User, pk=pk)
        if target.pk == request.user.pk:
            return api_error(
                message="O'zingizning hisobingizni o'chira olmaysiz",
                code='invalid',
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        target.delete()
        return api_success(data={})
