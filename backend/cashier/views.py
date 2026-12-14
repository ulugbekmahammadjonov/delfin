from django.utils import timezone
from rest_framework import serializers
from rest_framework.views import APIView
from core.responses import api_success
from orders.models import Order
from settings_app.models import ActionLog
from .models import Expense, ShiftCloseReport
from .serializers import ExpenseSerializer


class ShiftCloseReportSerializer(serializers.ModelSerializer):
    class Meta:
        model = ShiftCloseReport
        fields = (
            'id',
            'cash_total',
            'card_total',
            'qr_total',
            'total_income',
            'total_expenses',
            'net_profit',
            'notes',
            'closed_by',
            'created_at',
        )


def _compute_today_cashier_summary():
    today = timezone.localdate()
    today_orders = Order.objects.filter(created_at__date=today).exclude(status='cancelled')

    cash_rev = 0.0
    card_rev = 0.0
    for o in today_orders:
        if o.payment_status == 'not_paid':
            continue
        amount = (
            float(o.payment_amount)
            if o.payment_status == 'partial_paid' and o.payment_amount > 0
            else max(0.0, float(o.price or 0) - float(o.discount or 0))
        )
        if o.payment_method == 'card':
            card_rev += amount
        else:
            cash_rev += amount

    today_expenses = Expense.objects.filter(created_at__date=today)
    total_exp = sum(float(e.amount or 0) for e in today_expenses)
    total_rev = cash_rev + card_rev

    return {
        'cash_revenue': cash_rev,
        'card_revenue': card_rev,
        'qr_revenue': 0.0,
        'total_revenue': total_rev,
        'total_expenses': total_exp,
        'net_profit': total_rev - total_exp,
    }


class ExpenseListView(APIView):
    def get(self, request):
        expenses = Expense.objects.all()
        return api_success(data=ExpenseSerializer(expenses, many=True).data)


class ExpenseCreateView(APIView):
    def post(self, request):
        serializer = ExpenseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        now = timezone.localtime(timezone.now())
        author_name = (
            'Super Admin'
            if getattr(request.user, 'role', '') == 'super_admin'
            else request.user.username
        )
        expense = serializer.save(
            author=request.data.get('author') or author_name,
            time_str=now.strftime('%H:%M'),
        )
        return api_success(data=ExpenseSerializer(expense).data)


class CashierSummaryView(APIView):
    def get(self, request):
        return api_success(data=_compute_today_cashier_summary())


class CloseShiftView(APIView):
    def post(self, request):
        summary = _compute_today_cashier_summary()
        notes = (request.data or {}).get('notes', '')
        closed_by = (
            'Super Admin'
            if getattr(request.user, 'role', '') == 'super_admin'
            else request.user.username
        )
        report = ShiftCloseReport.objects.create(
            cash_total=summary['cash_revenue'],
            card_total=summary['card_revenue'],
            qr_total=summary['qr_revenue'],
            total_income=summary['total_revenue'],
            total_expenses=summary['total_expenses'],
            net_profit=summary['net_profit'],
            notes=notes,
            closed_by=closed_by,
        )
        ActionLog.objects.create(
            time_str=timezone.localtime(timezone.now()).strftime('%H:%M'),
            author=closed_by,
            action=f"SMENA YOPILDI: Tushum: {int(report.total_income):,} UZS, Xarajat: {int(report.total_expenses):,} UZS, Sof foyda: {int(report.net_profit):,} UZS",
        )
        return api_success(data=ShiftCloseReportSerializer(report).data)
