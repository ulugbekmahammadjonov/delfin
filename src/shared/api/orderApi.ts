import { apiRequest, ApiEnvelope } from './httpClient';
import { Session, PaymentStatus, SessionStatus, SessionExtraCharge } from '@/shared/types';
import { formatTime24, formatRoomName } from '@/shared/utils/dateUtils';

export interface BackendOrder {
  id: number;
  client_name: string;
  client_phone: string;
  room_name: string;
  time_status?: string;
  remaining_seconds?: number;
  overtime_seconds?: number;
  is_overtime?: boolean;
  created_at?: string;
  updated_at?: string;
  start_datatime?: string | null;
  end_datatime?: string | null;
  finished_datatime?: string | null;
  duration_hours?: number;
  is_vip?: boolean;
  status: string;
  person_count?: number;
  is_full_booking?: boolean;
  order_type?: string;
  price?: number;
  extra_debt?: number;
  base_unpaid?: number;
  current_debt?: number;
  extra_charges?: SessionExtraCharge[];
  discount?: number;
  payment_amount?: number;
  payment_status?: string;
  description?: string;
  client?: number | null;
  room?: number | null;
  bar_orders?: Array<{ productId: string; name: string; price: number; quantity: number }>;
  bar_total?: number;
}

function mapPaymentStatus(raw?: string): PaymentStatus {
  const s = (raw || '').toLowerCase();
  if (s === 'full_paid' || s === 'paid' || s === 'full') return 'full';
  if (s === 'partial_paid' || s === 'partial' || s === 'deposit') return 'deposit';
  return 'postpaid';
}

function mapOrderStatus(order: BackendOrder): SessionStatus {
  const s = (order.status || '').toLowerCase();
  if (s === 'cancelled' || s === 'canceled') {
    return 'cancelled';
  }
  if (
    s === 'completed' ||
    s === 'finished' ||
    s === 'done' ||
    s === 'closed' ||
    s === 'ended' ||
    Boolean(order.finished_datatime)
  ) {
    return 'completed';
  }
  if (s === 'booking') return 'booking';
  if (s === 'overtime' || (s === 'active' && order.is_overtime)) return 'overtime';
  return 'active';
}

function formatBookingDateLabel(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isToday) return 'Bugun';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function mapBackendOrderToSession(order: BackendOrder): Session {
  const status = mapOrderStatus(order);
  const price = Number(order.price) || 0;
  const discount = Number(order.discount) || 0;
  const totalAmount = Math.max(0, price - discount);
  const startIso = order.start_datatime || order.created_at || null;

  return {
    id: String(order.id),
    clientId: order.client !== null && order.client !== undefined ? String(order.client) : undefined,
    clientName: order.client_name || 'Mijoz',
    phone: order.client_phone || '',
    guestsCount: Number(order.person_count) || 1,
    roomId: order.room !== null && order.room !== undefined ? String(order.room) : undefined,
    roomName: formatRoomName(order.room_name),
    type: order.order_type === 'booking' || status === 'booking' ? 'booking' : 'instant',
    durationHours: Number(order.duration_hours) || 1,
    startTime: startIso,
    endTime: order.end_datatime || null,
    completedAt:
      order.finished_datatime || (status === 'cancelled' ? order.updated_at || null : null),
    baseAmount: price,
    extraAmount: 0,
    extraDebt: Number(order.extra_debt) || 0,
    baseUnpaid: Number(order.base_unpaid) || 0,
    currentDebt:
      order.current_debt !== undefined
        ? Number(order.current_debt) || 0
        : (Number(order.base_unpaid) || 0) + (Number(order.extra_debt) || 0),
    extraCharges: Array.isArray(order.extra_charges) ? order.extra_charges : [],
    barOrders: Array.isArray(order.bar_orders) ? order.bar_orders : [],
    barTotal: Number(order.bar_total) || 0,
    totalAmount,
    paymentStatus: mapPaymentStatus(order.payment_status),
    depositAmount: Number(order.payment_amount) || 0,
    notes: order.description || '',
    status,
    bookingDate: status === 'booking' ? formatBookingDateLabel(startIso) : null,
    bookingTime: status === 'booking' && startIso ? formatTime24(startIso) : null,
    isExclusive: Boolean(order.is_full_booking),
  };
}

export interface OrderRegistrationPayload {
  phone_number: string;
  client_name: string;
  room_id: number;
  person_count: number;
  type: 'instant' | 'booking';
  duration_hours: number;
  booking_datetime: string | null;
  is_exclusive: boolean;
  is_vip: boolean;
  custom_price: number | null;
  discount: number;
  payment_status: 'not_paid' | 'partial_paid' | 'full_paid';
  paid_amount: number;
  description: string;
}

export interface OrderMutationResponse extends BackendOrder {
  _room?: {
    id: number;
    name: string;
    capacity: number;
    status: 'empty' | 'in_partial_user' | 'in_full_use';
    price: number;
    vip_price: number;
    is_active: boolean;
  } | null;
  _old_room?: {
    id: number;
    name: string;
    capacity: number;
    status: 'empty' | 'in_partial_user' | 'in_full_use';
    price: number;
    vip_price: number;
    is_active: boolean;
  } | null;
  _client?: any | null;
  _old_client?: any | null;
  _product?: { id: number; stock: number } | null;
}

export const orderApi = {
  /**
   * POST /order/registration/
   */
  register(payload: OrderRegistrationPayload): Promise<ApiEnvelope<OrderMutationResponse>> {
    return apiRequest<OrderMutationResponse>('/order/registration/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  /**
   * GET /order/list/
   */
  getList(): Promise<ApiEnvelope<BackendOrder[]>> {
    return apiRequest<BackendOrder[]>('/order/list/', {
      method: 'GET',
    });
  },

  /**
   * POST /order/{id}/cancel/
   */
  cancel(id: string | number): Promise<ApiEnvelope<OrderMutationResponse>> {
    return apiRequest<OrderMutationResponse>(`/order/${id}/cancel/`, {
      method: 'POST',
    });
  },

  /**
   * POST /order/{id}/extend/
   */
  extend(id: string | number, extraMinutes: number = 30): Promise<ApiEnvelope<OrderMutationResponse>> {
    return apiRequest<OrderMutationResponse>(`/order/${id}/extend/`, {
      method: 'POST',
      body: JSON.stringify({ extra_minutes: extraMinutes }),
    });
  },

  /**
   * POST /order/{id}/pay-debt/
   */
  payDebt(id: string | number, amount?: number): Promise<ApiEnvelope<OrderMutationResponse>> {
    return apiRequest<OrderMutationResponse>(`/order/${id}/pay-debt/`, {
      method: 'POST',
      body: amount !== undefined ? JSON.stringify({ amount }) : undefined,
    });
  },

  /**
   * POST /order/{id}/add-charge/
   */
  addCharge(id: string | number, title: string, amount: number): Promise<ApiEnvelope<OrderMutationResponse>> {
    return apiRequest<OrderMutationResponse>(`/order/${id}/add-charge/`, {
      method: 'POST',
      body: JSON.stringify({ title, amount }),
    });
  },

  /**
   * POST /order/{id}/finish/
   */
  finish(id: string | number, leaveDebt: boolean = false, payAmount?: number): Promise<ApiEnvelope<OrderMutationResponse>> {
    const payload: Record<string, unknown> = { leave_debt: leaveDebt };
    if (payAmount !== undefined) payload.pay_amount = payAmount;
    return apiRequest<OrderMutationResponse>(`/order/${id}/finish/`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  /**
   * POST /order/{id}/start-booking/
   */
  startBooking(id: string | number): Promise<ApiEnvelope<OrderMutationResponse>> {
    return apiRequest<OrderMutationResponse>(`/order/${id}/start-booking/`, {
      method: 'POST',
    });
  },

  /**
   * PATCH /order/{id}/update/
   */
  update(id: string | number, payload: Record<string, unknown>): Promise<ApiEnvelope<OrderMutationResponse>> {
    return apiRequest<OrderMutationResponse>(`/order/${id}/update/`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  /**
   * POST /order/{id}/add-bar/
   */
  addBar(id: string | number, productId: string | number, quantity: number): Promise<ApiEnvelope<OrderMutationResponse>> {
    return apiRequest<OrderMutationResponse>(`/order/${id}/add-bar/`, {
      method: 'POST',
      body: JSON.stringify({ product_id: Number(productId), quantity }),
    });
  },

  /**
   * GET /order/dashboard/?period=bugun|hafta|oy|yil
   */
  getDashboardStats(period: string, signal?: AbortSignal): Promise<ApiEnvelope<{
    period: string;
    revenue: number;
    sauna_revenue: number;
    bar_revenue: number;
    guests_count: number;
    groups_count: number;
    cash_amount: number;
    card_amount: number;
    debt_amount: number;
    tariffs: { hour1: number; hour1_5: number; hour2: number; vip: number };
    visits_timeline?: Array<{ time: string; joriy: number; oldingi: number }>;
    revenue_timeline?: Array<{ day: string; sauna: number; bar: number }>;
  }>> {
    return apiRequest(`/order/dashboard/?period=${encodeURIComponent(period)}`, {
      method: 'GET',
      signal,
    });
  },
};
