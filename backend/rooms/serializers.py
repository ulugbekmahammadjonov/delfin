from rest_framework import serializers
from .models import Room


class RoomListSerializer(serializers.ModelSerializer):
    class Meta:
        model = Room
        fields = ('id', 'name', 'capacity', 'status', 'price', 'vip_price', 'is_active')


class RoomDetailSerializer(serializers.ModelSerializer):
    class Meta:
        model = Room
        fields = ('id', 'name', 'capacity', 'status', 'price', 'vip_price', 'is_active')
