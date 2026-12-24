import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './httpClient';
import type { PaginatedClientsParams } from './delfinApi';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
          return false;
        }
        return failureCount < 1;
      },
    },
    mutations: {
      retry: 0,
    },
  },
});

export const queryKeys = {
  orders: ['orders'] as const,
  rooms: ['rooms'] as const,
  clientsAll: ['clients'] as const,
  clientsLight: ['clients', 'light'] as const,
  clientsPaginatedAll: ['clients', 'paginated'] as const,
  clientsPaginated: (params: PaginatedClientsParams) =>
    ['clients', 'paginated', params] as const,
  clientsSearch: (search: string) => ['clients', 'search', search] as const,
  dashboardAll: ['dashboard'] as const,
  dashboard: (period: string) => ['dashboard', period] as const,
  products: ['products'] as const,
  cashierAll: ['cashier'] as const,
  expenses: ['cashier', 'expenses'] as const,
  cashierSummary: ['cashier', 'summary'] as const,
  staffMembers: ['staff', 'members'] as const,
  staffShifts: ['staff', 'shifts'] as const,
  tariffs: ['settings', 'tariffs'] as const,
  payroll: ['settings', 'payroll'] as const,
  logs: ['settings', 'logs'] as const,
  users: ['users'] as const,
};
