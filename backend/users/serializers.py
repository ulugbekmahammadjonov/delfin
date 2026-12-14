from django.contrib.auth import get_user_model
from rest_framework import serializers

User = get_user_model()


class UserListSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ('id', 'username', 'first_name', 'last_name', 'phone', 'role', 'is_active', 'date_joined')


class UserCreateSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(min_length=4, write_only=True)
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default='')
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True, default='')
    role = serializers.ChoiceField(choices=['admin', 'super_admin'], default='admin')
    is_active = serializers.BooleanField(default=True)

    def validate_username(self, value):
        clean = value.strip()
        if User.objects.filter(username__iexact=clean).exists():
            raise serializers.ValidationError("Bunday login (username) allaqachon mavjud.")
        return clean

    def create(self, validated_data):
        password = validated_data.pop('password')
        user = User(**validated_data)
        user.set_password(password)
        if user.role == 'super_admin':
            user.is_staff = True
            user.is_superuser = True
        user.save()
        return user


class UserUpdateSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150, required=False)
    password = serializers.CharField(min_length=4, required=False, allow_blank=True, write_only=True)
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)
    role = serializers.ChoiceField(choices=['admin', 'super_admin'], required=False)
    is_active = serializers.BooleanField(required=False)

    def validate_username(self, value):
        clean = value.strip()
        instance = self.context.get('instance')
        qs = User.objects.filter(username__iexact=clean)
        if instance is not None:
            qs = qs.exclude(pk=instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Bunday login (username) allaqachon band.")
        return clean

    def update(self, instance, validated_data):
        password = validated_data.pop('password', None)
        for attr, val in validated_data.items():
            setattr(instance, attr, val)
        if 'role' in validated_data:
            is_sa = validated_data['role'] == 'super_admin'
            instance.is_staff = is_sa
            instance.is_superuser = is_sa
        if password and password.strip():
            instance.set_password(password.strip())
        instance.save()
        return instance
