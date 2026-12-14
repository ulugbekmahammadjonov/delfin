from django.shortcuts import get_object_or_404
from rest_framework.views import APIView
from core.responses import api_success
from .models import Room
from .serializers import RoomListSerializer, RoomDetailSerializer


class RoomListView(APIView):
    def get(self, request):
        rooms = Room.objects.filter(is_active=True).order_by('id')
        serializer = RoomListSerializer(rooms, many=True)
        return api_success(data=serializer.data)


class RoomDetailView(APIView):
    def get(self, request, pk):
        room = get_object_or_404(Room, pk=pk)
        serializer = RoomDetailSerializer(room)
        return api_success(data=serializer.data)
