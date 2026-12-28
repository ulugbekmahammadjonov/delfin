import { apiRequest, ApiEnvelope } from './httpClient';
import { formatRoomName } from '@/shared/utils/dateUtils';
import {
  Client,
  Product,
  Expense,
  StaffMember,
  StaffShiftRecord,
  Tariffs,
  StaffBonusConfig,
  ActionLog,
} from '@/shared/types';

export interface PaginatedClientsParams {
  page?: number;
  pageSize?: number;
  search?: string;
  tab?: 'all' | 'bonus_eligible' | 'most_visits' | 'debtors' | 'blacklist';
  date?: string;
}

export interface ClientListStats {
  all: number;
  bonus_eligible: number;
  most_visits: number;
  debtors: number;
  total_debt_sum: number;
  blacklist: number;
}

export interface PaginatedClientsResponse {
  results: any[];
  count: number;
  page: number;
  page_size: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
  stats: ClientListStats;
}

export const clientApi = {
  getList(light: boolean = false): Promise<ApiEnvelope<any[]>> {
    return apiRequest<any[]>(light ? '/client/list/?light=1' : '/client/list/', { method: 'GET' });
  },
  getPaginatedList(
    params: PaginatedClientsParams = {},
    signal?: AbortSignal
  ): Promise<ApiEnvelope<PaginatedClientsResponse>> {
    const query = new URLSearchParams();
    query.set('page', String(params.page ?? 1));
    query.set('page_size', String(params.pageSize ?? 10));
    if (params.search?.trim()) query.set('search', params.search.trim());
    if (params.tab && params.tab !== 'all') query.set('tab', params.tab);
    if (params.date?.trim()) query.set('date', params.date.trim());
    return apiRequest<PaginatedClientsResponse>(`/client/list/?${query.toString()}`, {
      method: 'GET',
      signal,
    });
  },
  blacklist(id: string | number, reason: string): Promise<ApiEnvelope<any>> {
    return apiRequest<any>(`/client/${id}/blacklist/`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },
  unblacklist(id: string | number): Promise<ApiEnvelope<any>> {
    return apiRequest<any>(`/client/${id}/unblacklist/`, { method: 'POST' });
  },
  manageDebt(
    id: string | number,
    action: 'add' | 'pay',
    amount: number,
    note?: string
  ): Promise<ApiEnvelope<any>> {
    return apiRequest<any>(`/client/${id}/debt/`, {
      method: 'POST',
      body: JSON.stringify({ action, amount, note: note || '' }),
    });
  },
  delete(id: string | number): Promise<ApiEnvelope<{ id: number; name: string }>> {
    return apiRequest<{ id: number; name: string }>(`/client/${id}/delete/`, {
      method: 'DELETE',
    });
  },
};

export function mapBackendClient(c: any): Client {
  return {
    id: String(c.id),
    phone: c.phone || '',
    name: c.name || 'Mijoz',
    visitsCount: Number(c.visits_count) || 0,
    totalSpent: Number(c.total_spent) || 0,
    lastVisitDate: c.last_visit_date || '',
    debtAmount: Number(c.debt_amount) || 0,
    status: c.status || 'Mijoz',
    isBlacklisted: Boolean(c.is_blacklisted),
    blacklistReason: c.blacklist_reason || null,
    registeredDate: c.registered_date || '',
    notes: c.notes || '',
    visitsHistory: Array.isArray(c.visits_history)
      ? c.visits_history.map((v: any) => ({ ...v, roomName: formatRoomName(v?.roomName) }))
      : [],
    cancelledCount: Number(c.cancelled_count) || 0,
    cancelledDates: Array.isArray(c.cancelled_dates)
      ? c.cancelled_dates.map((cd: any) => ({
          ...cd,
          roomName: cd?.roomName ? formatRoomName(cd.roomName) : cd?.roomName,
        }))
      : [],
  };
}

export const productsApi = {
  getList(): Promise<ApiEnvelope<any[]>> {
    return apiRequest<any[]>('/products/list/', { method: 'GET' });
  },
  create(data: Omit<Product, 'id'>): Promise<ApiEnvelope<any>> {
    return apiRequest<any>('/products/create/', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  update(id: string | number, data: Partial<Product>): Promise<ApiEnvelope<any>> {
    return apiRequest<any>(`/products/${id}/update/`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },
};

export function mapBackendProduct(p: any): Product {
  return {
    id: String(p.id),
    name: p.name || '',
    category: p.category || 'Ichimliklar',
    price: Number(p.price) || 0,
    stock: Number(p.stock) || 0,
    icon: p.icon || '📦',
  };
}

export const cashierApi = {
  getExpenses(): Promise<ApiEnvelope<any[]>> {
    return apiRequest<any[]>('/cashier/expenses/', { method: 'GET' });
  },
  createExpense(data: { category: string; amount: number; note?: string }): Promise<ApiEnvelope<any>> {
    return apiRequest<any>('/cashier/expenses/create/', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  getSummary(): Promise<ApiEnvelope<{
    cash_revenue: number;
    card_revenue: number;
    qr_revenue: number;
    total_revenue: number;
    total_expenses: number;
    net_profit: number;
  }>> {
    return apiRequest('/cashier/summary/', { method: 'GET' });
  },
  closeShift(notes: string = ''): Promise<ApiEnvelope<any>> {
    return apiRequest('/cashier/close-shift/', {
      method: 'POST',
      body: JSON.stringify({ notes }),
    });
  },
};

export function mapBackendExpense(e: any): Expense {
  return {
    id: String(e.id),
    time: e.time || '',
    category: e.category || '',
    amount: Number(e.amount) || 0,
    note: e.note || '',
    author: e.author || '',
  };
}

export const staffApi = {
  getMembers(): Promise<ApiEnvelope<any[]>> {
    return apiRequest<any[]>('/staff/members/', { method: 'GET' });
  },
  createMember(data: Omit<StaffMember, 'id'>): Promise<ApiEnvelope<any>> {
    return apiRequest<any>('/staff/members/create/', {
      method: 'POST',
      body: JSON.stringify({
        name: data.name,
        role: data.role,
        phone: data.phone,
        hourly_rate: data.hourlyRate,
        status: data.status,
        hire_date: data.hireDate || null,
        notes: data.notes || '',
      }),
    });
  },
  updateMember(id: string | number, data: Partial<StaffMember>): Promise<ApiEnvelope<any>> {
    const payload: Record<string, unknown> = {};
    if (data.name !== undefined) payload.name = data.name;
    if (data.role !== undefined) payload.role = data.role;
    if (data.phone !== undefined) payload.phone = data.phone;
    if (data.hourlyRate !== undefined) payload.hourly_rate = data.hourlyRate;
    if (data.status !== undefined) payload.status = data.status;
    if (data.hireDate !== undefined) payload.hire_date = data.hireDate;
    if (data.notes !== undefined) payload.notes = data.notes;
    return apiRequest<any>(`/staff/members/${id}/update/`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  deleteMember(id: string | number): Promise<ApiEnvelope<any>> {
    return apiRequest<any>(`/staff/members/${id}/delete/`, { method: 'DELETE' });
  },
  getShifts(): Promise<ApiEnvelope<any[]>> {
    return apiRequest<any[]>('/staff/shifts/', { method: 'GET' });
  },
  createShift(
    data: Omit<StaffShiftRecord, 'id' | 'totalWorkHours' | 'earnedAmount' | 'balance' | 'debtAmount' | 'createdAt'>,
    syncToCashier: boolean = true
  ): Promise<ApiEnvelope<any>> {
    return apiRequest<any>('/staff/shifts/create/', {
      method: 'POST',
      body: JSON.stringify({
        employee: Number(data.employeeId),
        date: data.date,
        check_in_time: data.checkInTime,
        check_out_time: data.checkOutTime,
        break_hours: data.breakHours,
        break_reason: data.breakReason || '',
        hourly_rate: data.hourlyRate,
        cash_advance: data.cashAdvance,
        notes: data.notes || '',
        recorded_by: data.recordedBy || '',
        sync_to_cashier: syncToCashier,
      }),
    });
  },
  updateShift(id: string | number, data: Partial<StaffShiftRecord>): Promise<ApiEnvelope<any>> {
    const payload: Record<string, unknown> = {};
    if (data.date !== undefined) payload.date = data.date;
    if (data.checkInTime !== undefined) payload.check_in_time = data.checkInTime;
    if (data.checkOutTime !== undefined) payload.check_out_time = data.checkOutTime;
    if (data.breakHours !== undefined) payload.break_hours = data.breakHours;
    if (data.breakReason !== undefined) payload.break_reason = data.breakReason;
    if (data.hourlyRate !== undefined) payload.hourly_rate = data.hourlyRate;
    if (data.cashAdvance !== undefined) payload.cash_advance = data.cashAdvance;
    if (data.notes !== undefined) payload.notes = data.notes;
    return apiRequest<any>(`/staff/shifts/${id}/update/`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  deleteShift(id: string | number): Promise<ApiEnvelope<any>> {
    return apiRequest<any>(`/staff/shifts/${id}/delete/`, { method: 'DELETE' });
  },
};

export function mapBackendStaffMember(m: any): StaffMember {
  return {
    id: String(m.id),
    name: m.name || '',
    role: m.role || '',
    phone: m.phone || '',
    hourlyRate: Number(m.hourly_rate) || 20000,
    debtAmount: Number(m.debt_amount) || 0,
    status: m.status === 'inactive' ? 'inactive' : 'active',
    hireDate: m.hire_date || '',
    notes: m.notes || '',
  };
}

export function mapBackendStaffShift(s: any): StaffShiftRecord {
  return {
    id: String(s.id),
    employeeId: String(s.employee),
    employeeName: s.employee_name || '',
    date: s.date || '',
    checkInTime: s.check_in_time || '',
    checkOutTime: s.check_out_time || '',
    breakHours: Number(s.break_hours) || 0,
    breakReason: s.break_reason || '',
    regularHours: Number(s.regular_hours) || 0,
    bonusHours: Number(s.bonus_hours) || 0,
    totalWorkHours: Number(s.total_work_hours) || 0,
    hourlyRate: Number(s.hourly_rate) || 20000,
    bonusHourlyRate: Number(s.bonus_hourly_rate) || 25000,
    earnedAmount: Number(s.earned_amount) || 0,
    cashAdvance: Number(s.cash_advance) || 0,
    balance: Number(s.balance) || 0,
    debtAmount: Number(s.debt_amount) || 0,
    notes: s.notes || '',
    recordedBy: s.recorded_by || '',
    createdAt: s.created_at || '',
  };
}

export const settingsApi = {
  getTariffs(): Promise<ApiEnvelope<any>> {
    return apiRequest<any>('/tariff_settings/tariffs/', { method: 'GET' });
  },
  updateTariffs(t: Tariffs): Promise<ApiEnvelope<any>> {
    return apiRequest<any>('/tariff_settings/tariffs/', {
      method: 'PATCH',
      body: JSON.stringify({
        hour1: t.hour1,
        hour1_5: t.hour1_5,
        hour2: t.hour2,
        vip: t.vip,
      }),
    });
  },
  getPayroll(): Promise<ApiEnvelope<any>> {
    return apiRequest<any>('/tariff_settings/payroll/', { method: 'GET' });
  },
  updatePayroll(data: { defaultHourlyRate?: number; bonusConfig?: StaffBonusConfig }): Promise<ApiEnvelope<any>> {
    const payload: Record<string, unknown> = {};
    if (data.defaultHourlyRate !== undefined) payload.default_hourly_rate = data.defaultHourlyRate;
    if (data.bonusConfig) {
      payload.bonus_enabled = data.bonusConfig.enabled;
      payload.bonus_start_time = data.bonusConfig.startTime;
      payload.bonus_end_time = data.bonusConfig.endTime;
      payload.bonus_hourly_rate = data.bonusConfig.bonusHourlyRate;
    }
    return apiRequest<any>('/tariff_settings/payroll/', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  getLogs(): Promise<ApiEnvelope<any[]>> {
    return apiRequest<any[]>('/tariff_settings/logs/', { method: 'GET' });
  },
  createLog(action: string, author?: string): Promise<ApiEnvelope<any>> {
    return apiRequest<any>('/tariff_settings/logs/create/', {
      method: 'POST',
      body: JSON.stringify({ action, author }),
    });
  },
};

export function mapBackendTariffs(d: any): Tariffs {
  return {
    hour1: Number(d.hour1) || 180000,
    hour1_5: Number(d.hour1_5) || 250000,
    hour2: Number(d.hour2) || 320000,
    vip: Number(d.vip) || 500000,
  };
}

export function mapBackendActionLog(l: any): ActionLog {
  return {
    id: String(l.id),
    time: l.time || '',
    author: l.author || '',
    action: l.action || '',
  };
}
