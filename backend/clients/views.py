from django.shortcuts import get_object_or_404
from rest_framework.views import APIView
from core.responses import api_success
from .models import Client
from .serializers import ClientSerializer


class ClientListView(APIView):
    def get(self, request):
        clients = Client.objects.prefetch_related('orders__room').order_by('-visits_count', '-id')
        serializer = ClientSerializer(clients, many=True)
        return api_success(data=serializer.data)


class ClientBlacklistView(APIView):
    def post(self, request, pk):
        client = get_object_or_404(Client, pk=pk)
        reason = (request.data or {}).get('reason', "Sabab ko'rsatilmagan")
        client.is_blacklisted = True
        client.blacklist_reason = reason
        client.status = "Qora ro'yxat"
        client.save(update_fields=['is_blacklisted', 'blacklist_reason', 'status'])
        return api_success(data=ClientSerializer(client).data)


class ClientUnblacklistView(APIView):
    def post(self, request, pk):
        client = get_object_or_404(Client, pk=pk)
        client.is_blacklisted = False
        client.blacklist_reason = None
        client.status = 'Mijoz'
        client.save(update_fields=['is_blacklisted', 'blacklist_reason', 'status'])
        return api_success(data=ClientSerializer(client).data)
