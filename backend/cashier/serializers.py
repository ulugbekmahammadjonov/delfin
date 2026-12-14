from rest_framework import serializers
from .models import Expense


class ExpenseSerializer(serializers.ModelSerializer):
    time = serializers.SerializerMethodField()

    class Meta:
        model = Expense
        fields = ('id', 'time', 'category', 'amount', 'note', 'author', 'created_at')
        read_only_fields = ('id', 'time', 'created_at')

    def get_time(self, obj):
        if obj.time_str:
            return obj.time_str
        return obj.created_at.strftime('%H:%M') if obj.created_at else ''
