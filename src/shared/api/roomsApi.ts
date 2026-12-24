import { apiRequest, ApiEnvelope } from './httpClient';
import { Room, RoomStatus } from '@/shared/types';
import { formatRoomName } from '@/shared/utils/dateUtils';

export type BackendRoomStatus = 'empty' | 'in_partial_user' | 'in_full_use';

export interface BackendRoomListItem {
  id: number;
  name: string;
  capacity?: number;
  status: BackendRoomStatus;
  price?: number;
  vip_price?: number;
  is_active?: boolean;
}

export interface BackendRoomDetail {
  id: number;
  name: string;
  capacity: number;
  status: BackendRoomStatus;
  price: number;
  vip_price: number;
  is_active: boolean;
}

export function mapRoomStatus(status?: string): RoomStatus {
  if (status === 'in_full_use') return 'busy';
  if (status === 'in_partial_user') return 'partial';
  return 'free';
}

export function mapBackendRoomToRoom(
  item: BackendRoomListItem,
  detail?: BackendRoomDetail | null
): Room {
  const src = detail ?? item;
  const capacity = src.capacity ?? (item.name.toLowerCase().includes('katta') ? 30 : 7);
  return {
    id: String(item.id),
    name: formatRoomName(src.name || item.name),
    type: 'standard',
    capacity: Number(capacity) || 7,
    status: mapRoomStatus(src.status || item.status),
    currentSessionId: null,
    price: src.price !== undefined ? Number(src.price) : undefined,
    vipPrice: src.vip_price !== undefined ? Number(src.vip_price) : undefined,
    isActive: src.is_active ?? true,
  };
}

export const roomsApi = {
  /**
   * GET /rooms/list/
   */
  getList(): Promise<ApiEnvelope<BackendRoomListItem[]>> {
    return apiRequest<BackendRoomListItem[]>('/rooms/list/', {
      method: 'GET',
    });
  },

  /**
   * GET /rooms/{id}/detail/
   */
  getDetail(id: string | number): Promise<ApiEnvelope<BackendRoomDetail>> {
    return apiRequest<BackendRoomDetail>(`/rooms/${id}/detail/`, {
      method: 'GET',
    });
  },
};
