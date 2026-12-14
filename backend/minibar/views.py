from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.views import APIView
from core.responses import api_success
from .models import Product
from .serializers import ProductSerializer


class ProductListView(APIView):
    def get(self, request):
        products = Product.objects.all()
        return api_success(data=ProductSerializer(products, many=True).data)


class ProductCreateView(APIView):
    def post(self, request):
        serializer = ProductSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        product = serializer.save()
        return api_success(data=ProductSerializer(product).data, status_code=status.HTTP_200_OK)


class ProductUpdateView(APIView):
    def patch(self, request, pk):
        product = get_object_or_404(Product, pk=pk)
        serializer = ProductSerializer(product, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return api_success(data=serializer.data)
