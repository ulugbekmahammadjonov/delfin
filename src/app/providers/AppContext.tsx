import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from './AuthContext';
import {
  queryClient,
  queryKeys,
  orderApi,
  mapBackendOrderToSession,
  OrderMutationResponse,
  roomsApi,
  mapBackendRoomToRoom,
  clientApi,
  mapBackendClient,
  productsApi,
  mapBackendProduct,
  cashierApi,
  mapBackendExpense,
  staffApi,
  mapBackendStaffMember,
  mapBackendStaffShift,
  settingsApi,
  mapBackendTariffs,
  mapBackendActionLog,
} from '@/shared/api';
import {
  initialTariffs,
  getFreshRooms,
  initialClients,
  initialProducts,
  getFreshSessions,
  initialExpenses,
  initialActionLogs,
  initialStaffMembers,
  initialStaffShifts,
} from '@/shared/data/mockData';
import {
  Tariffs,
  Room,
  Client,
  Product,
  Session,
  Expense,
  ActionLog,
  BarOrderItem,
  RoomStatus,
  UserRole,
  AppContextType,
  StaffMember,
  StaffShiftRecord,
  StaffBonusConfig,
} from '@/shared/types';
import { soundManager } from '@/shared/utils/audio';
import { formatTime24, calculateShiftHours, calculateShiftBreakdown, formatSum } from '@/shared/utils/dateUtils';

const AppContext = createContext<AppContextType | null>(null);

// LocalStorage Helper
const loadLocal = <T,>(key: string, fallback: T): T => {
  try {
    const item = localStorage.getItem(`delfin_${key}`);
    return item ? JSON.parse(item) : fallback;
  } catch (e) {
    return fallback;
  }
};

const saveLocal = <T,>(key: string, value: T) => {
  try {
    localStorage.setItem(`delfin_${key}`, JSON.stringify(value));
  } catch (e) {
    console.warn('LocalStorage save failed', e);
  }
};

export function AppProvider({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuth();
  const [ordersError, setOrdersError] = useState<string | null>(null);

  // Settings
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => loadLocal('darkMode', true));
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => loadLocal('sound', true));
  const [userRole, setUserRole] = useState<UserRole>(() => loadLocal('role', 'super_admin'));

  useEffect(() => {
    if (isAuthenticated && (user?.role === 'super_admin' || user?.role === 'admin')) {
      setUserRole(user.role);
      saveLocal('role', user.role);
    }
  }, [isAuthenticated, user?.role]);
  const [autoPersist, setAutoPersist] = useState<boolean>(() => loadLocal('autoPersist', true));
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() =>
    loadLocal('sidebar_collapsed', false)
  );
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);

  const toggleSidebar = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      saveLocal('sidebar_collapsed', next);
      return next;
    });
  };

  useEffect(() => {
    setIsMobileSidebarOpen(false);
  }, [location.pathname]);

  // Route-based currentTab
  const getTabFromPath = (path: string): string => {
    if (path.startsWith('/registration')) return 'registration';
    if (path.startsWith('/rooms')) return 'rooms';
    if (path.startsWith('/minibar')) return 'minibar';
    if (path.startsWith('/crm')) return 'crm';
    if (path.startsWith('/cashier')) return 'cashier';
    if (path.startsWith('/staff')) return 'staff';
    if (path.startsWith('/settings')) return 'settings';
    return 'dashboard';
  };

  const currentTab = getTabFromPath(location.pathname);

  const setCurrentTab = (tab: string) => {
    const pathToTab: Record<string, string> = {
      dashboard: '/',
      registration: '/registration',
      rooms: '/rooms',
      minibar: '/minibar',
      crm: '/crm',
      cashier: '/cashier',
      staff: '/staff',
      settings: '/settings',
    };
    navigate(pathToTab[tab] || '/');
  };

  // Core Data States with localStorage fallback + React Query server-state cache
  const [localTariffs, setLocalTariffs] = useState<Tariffs>(() => loadLocal('tariffs', initialTariffs));
  const [localRooms, setLocalRooms] = useState<Room[]>(() => {
    const loaded = loadLocal<Room[]>('rooms', []);
    if (loaded && loaded.length > 0) {
      return loaded.map((r) => {
        const updatedName = r.name ? r.name.replace(/zal/gi, 'sauna').replace(/xona/gi, 'sauna') : r.name;
        return {
          ...r,
          name: updatedName,
          status: (r.status as string) === 'cleaning' ? ('free' as const) : r.status,
        };
      });
    }
    return isAuthenticated || localStorage.getItem('delfin_access_token') ? [] : getFreshRooms();
  });
  const [localClients, setLocalClients] = useState<Client[]>(() => {
    const loaded = loadLocal<Client[]>('clients', []);
    if (loaded && loaded.length > 0 && loaded.some((c) => c.visitsHistory && c.visitsHistory.length > 0)) {
      return loaded.map((c) => ({
        ...c,
        notes: c.notes ? c.notes.replace(/zal/gi, 'sauna').replace(/xona/gi, 'sauna') : c.notes,
        visitsHistory: Array.isArray(c.visitsHistory)
          ? c.visitsHistory.map((v) => ({
              ...v,
              roomName: v.roomName ? v.roomName.replace(/zal/gi, 'sauna').replace(/xona/gi, 'sauna') : 'Sauna',
            }))
          : [],
      }));
    }
    return initialClients;
  });
  const [localProducts, setLocalProducts] = useState<Product[]>(() => loadLocal('products', initialProducts));
  const [localSessions, setLocalSessions] = useState<Session[]>(() => {
    const hasSavedSessions = localStorage.getItem('delfin_sessions') !== null;
    if (hasSavedSessions) {
      const loaded = loadLocal<Session[]>('sessions', []);
      return Array.isArray(loaded)
        ? loaded.map((s) => ({
            ...s,
            roomName: s.roomName ? s.roomName.replace(/zal/gi, 'sauna').replace(/xona/gi, 'sauna') : 'Sauna',
            barOrders: Array.isArray(s.barOrders) ? s.barOrders : [],
          }))
        : [];
    }
    return isAuthenticated || localStorage.getItem('delfin_access_token') ? [] : getFreshSessions();
  });
  const [localExpenses, setLocalExpenses] = useState<Expense[]>(() => loadLocal('expenses', initialExpenses));
  const [localActionLogs, setLocalActionLogs] = useState<ActionLog[]>(() => loadLocal('actionLogs', initialActionLogs));

  // Staff & Payroll state
  const [defaultStaffHourlyRate, setDefaultStaffHourlyRateState] = useState<number>(() =>
    loadLocal('staff_hourly_rate', 20000)
  );
  const [localStaffMembers, setLocalStaffMembers] = useState<StaffMember[]>(() =>
    loadLocal('staff_members', initialStaffMembers)
  );
  const [localStaffShifts, setLocalStaffShifts] = useState<StaffShiftRecord[]>(() =>
    loadLocal('staff_shifts', initialStaffShifts)
  );
  const [staffBonusConfig, setStaffBonusConfigState] = useState<StaffBonusConfig>(() =>
    loadLocal('staff_bonus_config', {
      enabled: true,
      startTime: '20:00',
      endTime: '06:00',
      bonusHourlyRate: 25000,
    })
  );

  // Modals (placed before lazy queries so activeBarOrderSession / isShiftModalOpen can gate fetching)
  const [activeReceiptSession, setActiveReceiptSession] = useState<Session | null>(null);
  const [activeBarOrderSession, setActiveBarOrderSession] = useState<Session | null>(null);
  const [isShiftModalOpen, setIsShiftModalOpen] = useState<boolean>(false);

  // Global React Query caches (loaded on auth, kept fresh in background)
  const ordersQuery = useQuery({
    queryKey: queryKeys.orders,
    queryFn: async () => {
      const res: any = await orderApi.getList();
      const rawData = res?.data ?? res;
      const rawList = Array.isArray(rawData)
        ? rawData
        : Array.isArray(rawData?.results)
        ? rawData.results
        : [];
      return rawList.map(mapBackendOrderToSession) as Session[];
    },
    enabled: isAuthenticated,
    staleTime: 15_000,
    refetchInterval: 60_000,
  });

  const roomsQuery = useQuery({
    queryKey: queryKeys.rooms,
    queryFn: async () => {
      const res: any = await roomsApi.getList();
      const rawData = res?.data ?? res;
      const list = Array.isArray(rawData)
        ? rawData
        : Array.isArray(rawData?.results)
        ? rawData.results
        : [];
      return list
        .map((item: any) => mapBackendRoomToRoom(item))
        .filter((r: Room) => r.isActive !== false) as Room[];
    },
    enabled: isAuthenticated,
    staleTime: 30_000,
  });

  const clientsQuery = useQuery({
    queryKey: queryKeys.clientsLight,
    queryFn: async () => {
      const res = await clientApi.getList(true);
      return Array.isArray(res?.data) ? res.data.map(mapBackendClient) : [];
    },
    enabled: isAuthenticated,
    staleTime: 60_000,
  });

  const tariffsQuery = useQuery({
    queryKey: queryKeys.tariffs,
    queryFn: async () => {
      const res = await settingsApi.getTariffs();
      return res?.data ? mapBackendTariffs(res.data) : null;
    },
    enabled: isAuthenticated,
    staleTime: 5 * 60_000,
  });

  // Page-scoped lazy React Query caches (fetched only when needed, cached afterwards)
  const productsQuery = useQuery({
    queryKey: queryKeys.products,
    queryFn: async () => {
      const res = await productsApi.getList();
      return Array.isArray(res?.data) ? res.data.map(mapBackendProduct) : [];
    },
    enabled: isAuthenticated && (currentTab === 'minibar' || Boolean(activeBarOrderSession)),
    staleTime: 2 * 60_000,
  });

  const expensesQuery = useQuery({
    queryKey: queryKeys.expenses,
    queryFn: async () => {
      const res = await cashierApi.getExpenses();
      return Array.isArray(res?.data) ? res.data.map(mapBackendExpense) : [];
    },
    enabled: isAuthenticated && (currentTab === 'cashier' || currentTab === 'staff' || isShiftModalOpen),
    staleTime: 60_000,
  });

  const staffMembersQuery = useQuery({
    queryKey: queryKeys.staffMembers,
    queryFn: async () => {
      const res = await staffApi.getMembers();
      return Array.isArray(res?.data) ? res.data.map(mapBackendStaffMember) : [];
    },
    enabled: isAuthenticated && (currentTab === 'staff' || currentTab === 'settings'),
    staleTime: 2 * 60_000,
  });

  const staffShiftsQuery = useQuery({
    queryKey: queryKeys.staffShifts,
    queryFn: async () => {
      const res = await staffApi.getShifts();
      return Array.isArray(res?.data) ? res.data.map(mapBackendStaffShift) : [];
    },
    enabled: isAuthenticated && currentTab === 'staff',
    staleTime: 2 * 60_000,
  });

  const payrollQuery = useQuery({
    queryKey: queryKeys.payroll,
    queryFn: async () => {
      const res = await settingsApi.getPayroll();
      return res?.data ?? null;
    },
    enabled: isAuthenticated && (currentTab === 'staff' || currentTab === 'settings'),
    staleTime: 5 * 60_000,
  });

  const logsQuery = useQuery({
    queryKey: queryKeys.logs,
    queryFn: async () => {
      const res = await settingsApi.getLogs();
      return Array.isArray(res?.data) ? res.data.map(mapBackendActionLog) : [];
    },
    enabled: isAuthenticated && currentTab === 'settings',
    staleTime: 60_000,
  });

  // Sync payroll config from cached query when available
  useEffect(() => {
    const data = payrollQuery.data;
    if (!data) return;
    setDefaultStaffHourlyRateState(Number(data.default_hourly_rate) || 20000);
    setStaffBonusConfigState({
      enabled: Boolean(data.bonus_enabled),
      startTime: data.bonus_start_time || '20:00',
      endTime: data.bonus_end_time || '06:00',
      bonusHourlyRate: Number(data.bonus_hourly_rate) || 25000,
    });
  }, [payrollQuery.data]);

  // Unified read values (React Query cache is primary when authenticated)
  const sessions = isAuthenticated ? (ordersQuery.data ?? localSessions) : localSessions;
  const rooms = isAuthenticated ? (roomsQuery.data ?? localRooms) : localRooms;
  const clients = isAuthenticated ? (clientsQuery.data ?? localClients) : localClients;
  const tariffs = isAuthenticated ? (tariffsQuery.data ?? localTariffs) : localTariffs;
  const products = isAuthenticated ? (productsQuery.data ?? localProducts) : localProducts;
  const expenses = isAuthenticated ? (expensesQuery.data ?? localExpenses) : localExpenses;
  const staffMembers = isAuthenticated ? (staffMembersQuery.data ?? localStaffMembers) : localStaffMembers;
  const staffShifts = isAuthenticated ? (staffShiftsQuery.data ?? localStaffShifts) : localStaffShifts;
  const actionLogs = isAuthenticated ? (logsQuery.data ?? localActionLogs) : localActionLogs;
  const isOrdersLoading = isAuthenticated ? (ordersQuery.isLoading || ordersQuery.isFetching) : false;

  useEffect(() => {
    if (ordersQuery.error) {
      setOrdersError(
        ordersQuery.error instanceof Error
          ? ordersQuery.error.message
          : "Buyurtmalar ro'yxatini yuklashda xatolik"
      );
    } else if (roomsQuery.error) {
      setOrdersError(
        roomsQuery.error instanceof Error
          ? `Saunalar yuklanmadi: ${roomsQuery.error.message}`
          : "Xonalar ro'yxatini yuklashda xatolik"
      );
    }
  }, [ordersQuery.error, roomsQuery.error]);

  // Unified state setters (write to React Query cache when authenticated; skip partial writes to unloaded lazy caches)
  const createCachedSetter = useCallback(
    <T,>(
      key: readonly unknown[],
      fallbackRef: { current: T },
      setLocal: React.Dispatch<React.SetStateAction<T>>,
      skipIfUnloaded: boolean = false
    ): React.Dispatch<React.SetStateAction<T>> =>
      (updater) => {
        if (isAuthenticated) {
          if (skipIfUnloaded && queryClient.getQueryData(key) === undefined) {
            setLocal(updater);
            return;
          }
          queryClient.setQueryData<T>(key, (old) => {
            const base = old !== undefined ? old : fallbackRef.current;
            return typeof updater === 'function' ? (updater as (prev: T) => T)(base) : updater;
          });
        } else {
          setLocal(updater);
        }
      },
    [isAuthenticated]
  );

  const localSessionsRef = useRef(localSessions); localSessionsRef.current = localSessions;
  const localRoomsRef = useRef(localRooms); localRoomsRef.current = localRooms;
  const localClientsRef = useRef(localClients); localClientsRef.current = localClients;
  const localProductsRef = useRef(localProducts); localProductsRef.current = localProducts;
  const localExpensesRef = useRef(localExpenses); localExpensesRef.current = localExpenses;
  const localStaffMembersRef = useRef(localStaffMembers); localStaffMembersRef.current = localStaffMembers;
  const localStaffShiftsRef = useRef(localStaffShifts); localStaffShiftsRef.current = localStaffShifts;
  const localActionLogsRef = useRef(localActionLogs); localActionLogsRef.current = localActionLogs;
  const localTariffsRef = useRef(localTariffs); localTariffsRef.current = localTariffs;

  const setSessions = createCachedSetter(queryKeys.orders, localSessionsRef, setLocalSessions);
  const setRooms = createCachedSetter(queryKeys.rooms, localRoomsRef, setLocalRooms);
  const setClients = createCachedSetter(queryKeys.clientsLight, localClientsRef, setLocalClients);
  const setProducts = createCachedSetter(queryKeys.products, localProductsRef, setLocalProducts, true);
  const setExpenses = createCachedSetter(queryKeys.expenses, localExpensesRef, setLocalExpenses, true);
  const setStaffMembers = createCachedSetter(queryKeys.staffMembers, localStaffMembersRef, setLocalStaffMembers, true);
  const setStaffShifts = createCachedSetter(queryKeys.staffShifts, localStaffShiftsRef, setLocalStaffShifts, true);
  const setActionLogs = createCachedSetter(queryKeys.logs, localActionLogsRef, setLocalActionLogs, true);
  const setTariffsState = createCachedSetter(queryKeys.tariffs, localTariffsRef, setLocalTariffs);

  const setTariffs: React.Dispatch<React.SetStateAction<Tariffs>> = (value) => {
    setTariffsState((prev) => {
      const next = typeof value === 'function' ? value(prev) : value;
      if (isAuthenticated) {
        settingsApi.updateTariffs(next).catch((e) => console.warn('Tariff sync failed:', e));
      }
      return next;
    });
  };

  // Sync to LocalStorage if autoPersist is true
  useEffect(() => { saveLocal('darkMode', isDarkMode); }, [isDarkMode]);
  useEffect(() => { saveLocal('sound', soundEnabled); }, [soundEnabled]);
  useEffect(() => { saveLocal('role', userRole); }, [userRole]);
  useEffect(() => { saveLocal('autoPersist', autoPersist); }, [autoPersist]);

  useEffect(() => {
    if (autoPersist) saveLocal('tariffs', tariffs);
  }, [tariffs, autoPersist]);

  useEffect(() => {
    if (autoPersist) saveLocal('rooms', rooms);
  }, [rooms, autoPersist]);

  useEffect(() => {
    if (autoPersist) saveLocal('clients', clients);
  }, [clients, autoPersist]);

  useEffect(() => {
    if (autoPersist) saveLocal('products', products);
  }, [products, autoPersist]);

  useEffect(() => {
    if (autoPersist) saveLocal('sessions', sessions);
  }, [sessions, autoPersist]);

  useEffect(() => {
    if (autoPersist) saveLocal('expenses', expenses);
  }, [expenses, autoPersist]);

  useEffect(() => {
    if (autoPersist) saveLocal('actionLogs', actionLogs);
  }, [actionLogs, autoPersist]);

  useEffect(() => {
    if (autoPersist) saveLocal('staff_members', staffMembers);
  }, [staffMembers, autoPersist]);

  useEffect(() => {
    if (autoPersist) saveLocal('staff_shifts', staffShifts);
  }, [staffShifts, autoPersist]);

  useEffect(() => {
    if (autoPersist) saveLocal('staff_hourly_rate', defaultStaffHourlyRate);
  }, [defaultStaffHourlyRate, autoPersist]);

  useEffect(() => {
    if (autoPersist) saveLocal('staff_bonus_config', staffBonusConfig);
  }, [staffBonusConfig, autoPersist]);

  // Reset all data to default mock state
  const resetAllData = () => {
    const keys = [
      'tariffs',
      'rooms',
      'clients',
      'products',
      'sessions',
      'expenses',
      'actionLogs',
      'staff_members',
      'staff_shifts',
      'staff_hourly_rate',
      'staff_bonus_config',
    ];
    keys.forEach((k) => localStorage.removeItem(`delfin_${k}`));

    setTariffs(initialTariffs);
    setRooms(getFreshRooms());
    setClients(initialClients);
    setProducts(initialProducts);
    setSessions(getFreshSessions());
    setExpenses(initialExpenses);
    setActionLogs(initialActionLogs);
    setStaffMembers(initialStaffMembers);
    setStaffShifts(initialStaffShifts);
    setDefaultStaffHourlyRateState(20000);
    setStaffBonusConfigState({
      enabled: true,
      startTime: '20:00',
      endTime: '06:00',
      bonusHourlyRate: 25000,
    });

    soundManager.playSuccess();
  };

  // Reminder Modals
  const [activeBookingReminder, setActiveBookingReminder] = useState<Session | null>(null);
  const [remindedBookingIds, setRemindedBookingIds] = useState<Set<string>>(() => {
    const saved = loadLocal<string[]>('reminded_bookings', []);
    return new Set(Array.isArray(saved) ? saved : []);
  });
  const [snoozedBookings, setSnoozedBookings] = useState<Record<string, number>>(() => {
    const saved = loadLocal<Record<string, number>>('snoozed_bookings', {});
    return saved && typeof saved === 'object' ? saved : {};
  });
  const [activeSessionEndingReminder, setActiveSessionEndingReminder] = useState<Session | null>(null);
  const [acknowledgedEndingIds, setAcknowledgedEndingIds] = useState<Set<string>>(() => {
    const saved = loadLocal<string[]>('ack_ending_sessions', []);
    return new Set(Array.isArray(saved) ? saved : []);
  });
  const [snoozedEndingSessions, setSnoozedEndingSessions] = useState<Record<string, number>>(() => {
    const saved = loadLocal<Record<string, number>>('snoozed_ending_sessions', {});
    return saved && typeof saved === 'object' ? saved : {};
  });
  const [quickRegPrefill, setQuickRegPrefill] = useState<any>(null);

  // Overtime & reminder check refs (no 1-second full-app re-render!)
  const [alertedOvertimeIds, setAlertedOvertimeIds] = useState<Set<string>>(new Set());
  const sessionsRef = useRef(sessions);
  const alertedOvertimeIdsRef = useRef(alertedOvertimeIds);
  const remindedBookingIdsRef = useRef(remindedBookingIds);
  const snoozedBookingsRef = useRef(snoozedBookings);
  const activeBookingReminderRef = useRef(activeBookingReminder);
  const acknowledgedEndingIdsRef = useRef(acknowledgedEndingIds);
  const snoozedEndingSessionsRef = useRef(snoozedEndingSessions);
  const activeSessionEndingReminderRef = useRef(activeSessionEndingReminder);
  const addLogRef = useRef<(msg: string) => void>(() => {});

  sessionsRef.current = sessions;
  alertedOvertimeIdsRef.current = alertedOvertimeIds;
  remindedBookingIdsRef.current = remindedBookingIds;
  snoozedBookingsRef.current = snoozedBookings;
  activeBookingReminderRef.current = activeBookingReminder;
  acknowledgedEndingIdsRef.current = acknowledgedEndingIds;
  snoozedEndingSessionsRef.current = snoozedEndingSessions;
  activeSessionEndingReminderRef.current = activeSessionEndingReminder;

  // Dark mode class sync
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  // Audio manager toggle sync
  useEffect(() => {
    soundManager.setEnabled(soundEnabled);
  }, [soundEnabled]);

  // Single stable 1-second timer for overtime & reminders — zero re-renders unless state actually transitions
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      const curSessions = sessionsRef.current;

      const newlyOvertimeIds: string[] = [];
      const newlyAlerted: Session[] = [];
      for (const s of curSessions) {
        if (s.status === 'active' && s.endTime) {
          const diff = new Date(s.endTime).getTime() - now;
          if (diff <= 0) {
            newlyOvertimeIds.push(s.id);
            if (!alertedOvertimeIdsRef.current.has(s.id)) {
              newlyAlerted.push(s);
            }
          }
        }
      }
      if (newlyOvertimeIds.length > 0) {
        const otSet = new Set(newlyOvertimeIds);
        setSessions((prev) =>
          prev.map((item) => (otSet.has(item.id) ? { ...item, status: 'overtime' } : item))
        );
      }
      if (newlyAlerted.length > 0) {
        soundManager.playOvertimeDing();
        setAlertedOvertimeIds((prev) => {
          const next = new Set(prev);
          newlyAlerted.forEach((s) => next.add(s.id));
          return next;
        });
        newlyAlerted.forEach((s) =>
          addLogRef.current(`DIQQAT: "${s.clientName}" (${s.roomName}) seans vaqti tugadi va overtime boshlandi!`)
        );
      }

      // Check booking reminders (30 min before arrival, repeats every 5 min until "Ogohlantirdim")
      let bookingReminderOpen = false;
      const curBookingReminder = activeBookingReminderRef.current;
      const curEndingReminder = activeSessionEndingReminderRef.current;
      if (curBookingReminder) {
        const stillBooking = curSessions.find(
          (s) => s.id === curBookingReminder.id && s.status === 'booking'
        );
        if (!stillBooking) {
          setActiveBookingReminder(null);
        } else {
          bookingReminderOpen = true;
          if (stillBooking !== curBookingReminder) {
            setActiveBookingReminder(stillBooking);
          }
        }
      } else if (!curEndingReminder) {
        const dueBookings = curSessions
          .filter((s) => {
            if (s.status !== 'booking') return false;
            if (remindedBookingIdsRef.current.has(s.id)) return false;
            const snoozeUntil = snoozedBookingsRef.current[s.id] || 0;
            if (now < snoozeUntil) return false;
            const startMs = s.startTime
              ? new Date(s.startTime).getTime()
              : new Date(buildBookingIso(s.bookingDate, s.bookingTime)).getTime();
            if (isNaN(startMs)) return false;
            const diffToStart = startMs - now;
            return diffToStart > -30 * 60 * 1000 && diffToStart <= 30 * 60 * 1000;
          })
          .sort((a, b) => {
            const aMs = a.startTime
              ? new Date(a.startTime).getTime()
              : new Date(buildBookingIso(a.bookingDate, a.bookingTime)).getTime();
            const bMs = b.startTime
              ? new Date(b.startTime).getTime()
              : new Date(buildBookingIso(b.bookingDate, b.bookingTime)).getTime();
            return aMs - bMs;
          });

        if (dueBookings.length > 0) {
          soundManager.playOvertimeDing();
          setActiveBookingReminder(dueBookings[0]);
          bookingReminderOpen = true;
        }
      }

      // Check active session ending reminders (15 min before end, repeats every 5 min until confirmed)
      if (curEndingReminder) {
        const stillActive = curSessions.find(
          (s) =>
            s.id === curEndingReminder.id &&
            (s.status === 'active' || s.status === 'overtime')
        );
        const endMs = stillActive?.endTime ? new Date(stillActive.endTime).getTime() : NaN;
        if (!stillActive || isNaN(endMs) || endMs - now > 15 * 60 * 1000) {
          setActiveSessionEndingReminder(null);
        } else if (stillActive !== curEndingReminder) {
          setActiveSessionEndingReminder(stillActive);
        }
      } else if (!bookingReminderOpen) {
        const dueEnding = curSessions
          .filter((s) => {
            if (s.status !== 'active' && s.status !== 'overtime') return false;
            if (!s.endTime) return false;
            if (acknowledgedEndingIdsRef.current.has(s.id)) return false;
            const snoozeUntil = snoozedEndingSessionsRef.current[s.id] || 0;
            if (now < snoozeUntil) return false;
            const endMs = new Date(s.endTime).getTime();
            if (isNaN(endMs)) return false;
            return endMs - now <= 15 * 60 * 1000;
          })
          .sort((a, b) => {
            const aMs = a.endTime ? new Date(a.endTime).getTime() : Infinity;
            const bMs = b.endTime ? new Date(b.endTime).getTime() : Infinity;
            return aMs - bMs;
          });

        if (dueEnding.length > 0) {
          soundManager.playOvertimeDing();
          setActiveSessionEndingReminder(dueEnding[0]);
        }
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  const addLog = (actionText: string) => {
    const nowTime = formatTime24(new Date());
    const authorName = userRole === 'super_admin' ? 'Super Admin' : 'Dilshod (Administrator)';
    const newLog: ActionLog = {
      id: 'l_' + Date.now(),
      time: nowTime,
      author: authorName,
      action: actionText,
    };
    setActionLogs((prev) => [newLog, ...prev]);
    if (isAuthenticated) {
      settingsApi.createLog(actionText, authorName).catch(() => {});
    }
  };
  addLogRef.current = addLog;

  const sortSessionsList = useCallback((list: Session[]): Session[] => {
    const active: Session[] = [];
    const bookings: Session[] = [];
    const completed: Session[] = [];
    for (const s of list) {
      if (s.status === 'booking') bookings.push(s);
      else if (s.status === 'completed' || s.status === 'cancelled') completed.push(s);
      else active.push(s);
    }
    bookings.sort((a, b) => {
      const am = a.startTime ? new Date(a.startTime).getTime() : 0;
      const bm = b.startTime ? new Date(b.startTime).getTime() : 0;
      if (am !== bm) return am - bm;
      return Number(a.id) - Number(b.id);
    });
    completed.sort((a, b) => {
      const am = a.completedAt ? new Date(a.completedAt).getTime() : 0;
      const bm = b.completedAt ? new Date(b.completedAt).getTime() : 0;
      if (am !== bm) return bm - am;
      return Number(b.id) - Number(a.id);
    });
    return [...active, ...bookings, ...completed];
  }, []);

  const applyOrderMutation = useCallback(
    (raw?: OrderMutationResponse | null): Session | null => {
      if (!raw || raw.id === undefined || raw.id === null) return null;
      const mappedSession = mapBackendOrderToSession(raw);
      setSessions((prev) => {
        const exists = prev.some((s) => s.id === mappedSession.id);
        const next = exists
          ? prev.map((s) => (s.id === mappedSession.id ? mappedSession : s))
          : [mappedSession, ...prev];
        return sortSessionsList(next);
      });

      const patchRoom = (roomRaw?: OrderMutationResponse['_room']) => {
        if (!roomRaw || roomRaw.id === undefined) return;
        const mappedRoom = mapBackendRoomToRoom(roomRaw, roomRaw);
        setRooms((prev) =>
          prev.some((r) => r.id === mappedRoom.id)
            ? prev.map((r) => (r.id === mappedRoom.id ? mappedRoom : r))
            : [...prev, mappedRoom]
        );
      };
      patchRoom(raw._room);
      patchRoom(raw._old_room);

      const patchClient = (clientRaw?: any) => {
        if (!clientRaw || clientRaw.id === undefined) return;
        const mappedClient = mapBackendClient(clientRaw);
        setClients((prev) => {
          const exists = prev.some((c) => c.id === mappedClient.id);
          const next = exists
            ? prev.map((c) => (c.id === mappedClient.id ? { ...c, ...mappedClient, visitsHistory: c.visitsHistory } : c))
            : [mappedClient, ...prev];
          return next.sort((a, b) => b.visitsCount - a.visitsCount);
        });
      };
      patchClient(raw._client);
      patchClient(raw._old_client);

      if (raw._product && raw._product.id !== undefined) {
        const prodId = String(raw._product.id);
        const prodStock = Number(raw._product.stock);
        setProducts((prev) =>
          prev.map((p) => (p.id === prodId ? { ...p, stock: prodStock } : p))
        );
      }

      // Mark secondary page caches stale so they refetch cleanly when viewed (or immediately if active)
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboardAll });
      queryClient.invalidateQueries({ queryKey: queryKeys.clientsPaginatedAll });
      queryClient.invalidateQueries({ queryKey: queryKeys.cashierSummary });

      return mappedSession;
    },
    [sortSessionsList, setSessions, setRooms, setClients, setProducts]
  );

  const addProduct = async (prodData: Omit<Product, 'id'>) => {
    const tempProd: Product = { ...prodData, id: 'p_' + Date.now() };
    setProducts((prev) => [tempProd, ...prev]);
    if (isAuthenticated) {
      try {
        const res = await productsApi.create(prodData);
        if (res?.data) {
          const saved = mapBackendProduct(res.data);
          setProducts((prev) => [saved, ...prev.filter((p) => p.id !== tempProd.id)]);
        }
      } catch (err) {
        console.warn('Product create API error:', err);
      }
    }
    soundManager.playSuccess();
    addLog(`Yangi mahsulot omborga qo'shildi: ${prodData.name} (${prodData.stock} ta, narxi: ${formatSum(prodData.price)} UZS)`);
  };

  const updateProductStock = async (prodId: string, delta: number) => {
    const target = products.find((p) => p.id === prodId);
    const nextStock = Math.max(0, (target?.stock || 0) + delta);
    setProducts((prev) =>
      prev.map((p) => (p.id === prodId ? { ...p, stock: Math.max(0, p.stock + delta) } : p))
    );
    if (isAuthenticated && /^\d+$/.test(prodId)) {
      try {
        await productsApi.update(prodId, { stock: nextStock });
      } catch (err) {
        console.warn('Product stock update API error:', err);
      }
    }
  };

  const findClientByPhone = (rawPhone: string): Client | undefined => {
    const clean = rawPhone.replace(/\D/g, '');
    return clients.find((c) => c.phone.replace(/\D/g, '').endsWith(clean.slice(-9)));
  };

  const upsertClient = (clientData: { phone: string; name: string; amount?: number }): Client => {
    const existing = findClientByPhone(clientData.phone);
    if (existing) {
      const updated: Client = {
        ...existing,
        name: clientData.name || existing.name,
        visitsCount: existing.visitsCount + 1,
        totalSpent: existing.totalSpent + (clientData.amount || 0),
        lastVisitDate: new Date().toISOString().split('T')[0],
      };
      setClients((prev) => [updated, ...prev.filter((c) => c.id !== existing.id)]);
      return updated;
    } else {
      const newClient: Client = {
        id: 'c_' + Date.now(),
        phone: clientData.phone,
        name: clientData.name,
        visitsCount: 1,
        totalSpent: clientData.amount || 0,
        lastVisitDate: new Date().toISOString().split('T')[0],
        registeredDate: new Date().toISOString().split('T')[0],
        status: 'Yangi mijoz',
        isBlacklisted: false,
        blacklistReason: null,
      };
      setClients((prev) => [newClient, ...prev]);
      return newClient;
    }
  };

  const buildBookingIso = (bookingDate?: string | null, bookingTime?: string | null): string => {
    const now = new Date();
    const target = new Date(now);
    if (bookingDate === 'Ertaga') {
      target.setDate(target.getDate() + 1);
    } else if (bookingDate && /^\d{4}-\d{2}-\d{2}$/.test(bookingDate)) {
      const [y, m, d] = bookingDate.split('-').map(Number);
      target.setFullYear(y, m - 1, d);
    }
    if (bookingTime && /^\d{1,2}:\d{2}$/.test(bookingTime)) {
      const [h, min] = bookingTime.split(':').map(Number);
      target.setHours(h, min, 0, 0);
    }
    return target.toISOString();
  };

  const addSession = async (
    sessionData: Partial<Session> & { clientName: string; phone: string }
  ): Promise<Session | void> => {
    const duration = sessionData.durationHours || 1;

    if (isAuthenticated) {
      const numericRoomId = parseInt(String(sessionData.roomId || '1').replace(/\D/g, ''), 10) || 1;
      const backendPaymentStatus: 'full_paid' | 'partial_paid' | 'not_paid' =
        sessionData.paymentStatus === 'full'
          ? 'full_paid'
          : sessionData.paymentStatus === 'deposit'
          ? 'partial_paid'
          : 'not_paid';
      const paidAmount =
        sessionData.paymentStatus === 'full'
          ? Number(sessionData.totalAmount) || 0
          : sessionData.paymentStatus === 'deposit'
          ? Number(sessionData.depositAmount) || 0
          : 0;

      const res = await orderApi.register({
        phone_number: sessionData.phone.replace(/\s+/g, '').trim().slice(0, 20),
        client_name: sessionData.clientName.trim().slice(0, 150),
        room_id: numericRoomId,
        person_count: Math.max(1, Math.round(Number(sessionData.guestsCount) || 1)),
        type: sessionData.type === 'booking' ? 'booking' : 'instant',
        duration_hours: Number(duration) || 1.5,
        booking_datetime:
          sessionData.type === 'booking'
            ? buildBookingIso(sessionData.bookingDate, sessionData.bookingTime)
            : null,
        is_exclusive: Boolean(sessionData.isExclusive),
        is_vip: Boolean(sessionData.isVip),
        custom_price:
          sessionData.customPrice !== undefined && sessionData.customPrice !== null
            ? Number(sessionData.customPrice)
            : null,
        discount: Math.max(0, Math.round(Number(sessionData.discount) || 0)),
        payment_status: backendPaymentStatus,
        paid_amount: paidAmount,
        description: sessionData.notes || '',
      });

      const patched = applyOrderMutation(res?.data);
      if (!patched) {
        await Promise.all([refreshOrders(), refreshRooms(), refreshClients()]);
      }
      soundManager.playSuccess();
      addLog(
        sessionData.type === 'booking'
          ? `Oldindan bron qilindi: ${sessionData.roomName} (${sessionData.clientName}, kelish: ${sessionData.bookingDate} ${sessionData.bookingTime})`
          : `Yangi seans boshlandi: ${sessionData.roomName} (${sessionData.clientName}, ${duration} soat, ${formatSum(sessionData.totalAmount)} so'm)`
      );
      return patched || undefined;
    }

    const newId = 's_' + Date.now();
    const startTime = sessionData.startTime || new Date().toISOString();
    const endTime = sessionData.endTime || new Date(new Date(startTime).getTime() + duration * 3600000).toISOString();

    const newSession: Session = {
      id: newId,
      clientName: sessionData.clientName,
      phone: sessionData.phone,
      guestsCount: sessionData.guestsCount || 1,
      roomId: sessionData.roomId,
      roomName: sessionData.roomName || 'Sauna',
      type: sessionData.type || 'instant',
      durationHours: duration,
      startTime: startTime,
      endTime: endTime,
      baseAmount: sessionData.baseAmount || 0,
      extraAmount: sessionData.extraAmount || 0,
      barOrders: sessionData.barOrders || [],
      barTotal: sessionData.barTotal || 0,
      totalAmount: sessionData.totalAmount || 0,
      paymentStatus: sessionData.paymentStatus || 'postpaid',
      depositAmount: sessionData.depositAmount || 0,
      notes: sessionData.notes || '',
      status: sessionData.type === 'instant' ? 'active' : 'booking',
      bookingDate: sessionData.bookingDate || null,
      bookingTime: sessionData.bookingTime || null,
      isExclusive: sessionData.isExclusive || false,
      isBonus: sessionData.isBonus || false,
    };

    setSessions((prev) => [newSession, ...prev]);

    if (sessionData.type === 'instant' && sessionData.roomId) {
      setRooms((prev) =>
        prev.map((r) => {
          if (r.id !== sessionData.roomId) return r;
          const currentActive = sessions.filter(
            (s) => s.roomId === r.id && (s.status === 'active' || s.status === 'overtime')
          );
          const hasExclusive = Boolean(sessionData.isExclusive || currentActive.some((s) => s.isExclusive));
          const totalGuests =
            currentActive.reduce((acc, s) => acc + (s.guestsCount || 0), 0) + (sessionData.guestsCount || 1);
          const newStatus: RoomStatus = (hasExclusive || totalGuests >= r.capacity) ? 'busy' : 'partial';
          return { ...r, status: newStatus, currentSessionId: newId };
        })
      );
    }

    upsertClient({
      phone: sessionData.phone,
      name: sessionData.clientName,
      amount: sessionData.totalAmount,
    });

    soundManager.playSuccess();
    addLog(
      sessionData.type === 'instant'
        ? `Yangi seans boshlandi: ${sessionData.roomName} (${sessionData.clientName}, ${duration} soat, ${formatSum(sessionData.totalAmount)} so'm)`
        : `Oldindan bron qilindi: ${sessionData.roomName} (${sessionData.clientName}, kelish: ${sessionData.bookingDate} ${sessionData.bookingTime})`
    );

    return newSession;
  };

  const refreshClients = useCallback(async () => {
    if (!isAuthenticated) return;
    await queryClient.invalidateQueries({ queryKey: queryKeys.clientsLight });
  }, [isAuthenticated]);

  const refreshRooms = useCallback(async () => {
    if (!isAuthenticated) return;
    await queryClient.invalidateQueries({ queryKey: queryKeys.rooms });
  }, [isAuthenticated]);

  const refreshOrders = useCallback(async () => {
    if (!isAuthenticated) return;
    setOrdersError(null);
    await queryClient.refetchQueries({ queryKey: queryKeys.orders });
  }, [isAuthenticated]);

  const clearEndingReminderState = (sessionId: string) => {
    setAcknowledgedEndingIds((prev) => {
      if (!prev.has(sessionId)) return prev;
      const next = new Set(prev);
      next.delete(sessionId);
      saveLocal('ack_ending_sessions', Array.from(next));
      return next;
    });
    setSnoozedEndingSessions((prev) => {
      if (!(sessionId in prev)) return prev;
      const next = { ...prev };
      delete next[sessionId];
      saveLocal('snoozed_ending_sessions', next);
      return next;
    });
  };

  const extendSessionTime = async (sessionId: string, extraMinutes: number) => {
    clearEndingReminderState(sessionId);
    const isServerOrder = isAuthenticated && /^\d+$/.test(sessionId);
    if (isServerOrder) {
      setOrdersError(null);
      try {
        const res = await orderApi.extend(sessionId, extraMinutes);
        if (!applyOrderMutation(res?.data)) {
          await Promise.all([refreshOrders(), refreshRooms(), refreshClients()]);
        }
        soundManager.playSuccess();
        addLog(`Seans uzaytirildi (API ID: ${sessionId})`);
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Seansni uzaytirishda xatolik";
        setOrdersError(msg);
        return;
      }
    }

    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== sessionId) return s;
        const currentEnd = s.endTime ? new Date(s.endTime).getTime() : Date.now();
        const newEndTime = new Date(currentEnd + extraMinutes * 60000).toISOString();
        const extraHours = extraMinutes / 60;
        const room = rooms.find((r) => r.id === s.roomId);
        const billingGuests =
          s.isExclusive && room
            ? Math.max(s.guestsCount || 1, room.capacity)
            : Math.max(1, s.guestsCount || 1);
        const perPersonCost = Math.round(tariffs.hour1 * extraHours);
        const addedCost = perPersonCost * billingGuests;
        const newCharge = {
          id: 'ch_' + Date.now(),
          chargeType: 'extra_time' as const,
          title: `+${extraMinutes} daq qo'shimcha vaqt (${billingGuests} kishi × ${formatSum(perPersonCost)})`,
          amount: addedCost,
          createdAt: new Date().toISOString(),
        };

        return {
          ...s,
          endTime: newEndTime,
          durationHours: s.durationHours + extraHours,
          extraDebt: (s.extraDebt || 0) + addedCost,
          extraCharges: [...(s.extraCharges || []), newCharge],
          status: 'active' as const,
        };
      })
    );

    soundManager.playSuccess();
    addLog(`Seans uzaytirildi (+${extraMinutes} daqiqa, ID: ${sessionId})`);
  };

  const addSessionCharge = async (sessionId: string, title: string, amount: number) => {
    const cleanTitle = title.trim();
    const cleanAmount = Math.max(0, Number(amount) || 0);
    if (!cleanTitle || cleanAmount <= 0) {
      throw new Error("Izoh va summa to'g'ri kiritilishi shart");
    }

    const isServerOrder = isAuthenticated && /^\d+$/.test(sessionId);
    if (isServerOrder) {
      setOrdersError(null);
      const res = await orderApi.addCharge(sessionId, cleanTitle, cleanAmount);
      if (!applyOrderMutation(res?.data)) {
        await Promise.all([refreshOrders(), refreshClients()]);
      }
      soundManager.playSuccess();
      addLog(`Xarid/qarz qo'shildi: ${cleanTitle} (+${formatSum(cleanAmount)} UZS, ID: ${sessionId})`);
      return;
    }

    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== sessionId) return s;
        const newCharge = {
          id: 'ch_' + Date.now(),
          chargeType: 'purchase' as const,
          title: cleanTitle,
          amount: cleanAmount,
          createdAt: new Date().toISOString(),
        };
        const nextExtraDebt = (s.extraDebt || 0) + cleanAmount;
        const baseUnpaid = s.paymentStatus === 'full' ? 0 : Math.max(0, s.totalAmount - (s.depositAmount || 0));
        return {
          ...s,
          extraDebt: nextExtraDebt,
          currentDebt: baseUnpaid + nextExtraDebt,
          extraCharges: [...(s.extraCharges || []), newCharge],
        };
      })
    );
    soundManager.playSuccess();
    addLog(`Xarid/qarz qo'shildi: ${cleanTitle} (+${formatSum(cleanAmount)} UZS, ID: ${sessionId})`);
  };

  const paySessionDebt = async (sessionId: string, amount?: number) => {
    const isServerOrder = isAuthenticated && /^\d+$/.test(sessionId);
    if (isServerOrder) {
      setOrdersError(null);
      try {
        const res = await orderApi.payDebt(sessionId, amount);
        if (!applyOrderMutation(res?.data)) {
          await Promise.all([refreshOrders(), refreshClients()]);
        }
        soundManager.playSuccess();
        addLog(
          amount !== undefined
            ? `Seans qarzidan to'lov qilindi (${formatSum(amount)} UZS, API ID: ${sessionId})`
            : `Seans qarzi to'liq to'landi (API ID: ${sessionId})`
        );
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Qarzni to'lashda xatolik";
        setOrdersError(msg);
        throw err;
      }
    }

    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== sessionId) return s;
        const extra = s.extraDebt || 0;
        const nextTotal = s.totalAmount + extra;
        const currentPaid = s.paymentStatus === 'full' ? s.totalAmount : s.depositAmount || 0;
        const due = Math.max(0, nextTotal - currentPaid);
        const applied = amount !== undefined ? Math.min(Math.max(0, amount), due) : due;
        const nextPaid = currentPaid + applied;
        const nextStatus = nextPaid >= nextTotal ? ('full' as const) : nextPaid > 0 ? ('deposit' as const) : ('postpaid' as const);
        return {
          ...s,
          totalAmount: nextTotal,
          depositAmount: nextPaid,
          paymentStatus: nextStatus,
          extraDebt: 0,
          baseUnpaid: Math.max(0, nextTotal - nextPaid),
          currentDebt: Math.max(0, nextTotal - nextPaid),
        };
      })
    );
    soundManager.playSuccess();
    addLog(`Seans qarzi to'landi (ID: ${sessionId})`);
  };

  const finishSession = async (sessionId: string, leaveDebt: boolean = false, payAmount?: number) => {
    const isServerOrder = isAuthenticated && /^\d+$/.test(sessionId);
    if (isServerOrder) {
      setOrdersError(null);
      try {
        const res = await orderApi.finish(sessionId, leaveDebt, payAmount);
        if (!applyOrderMutation(res?.data)) {
          await Promise.all([refreshOrders(), refreshRooms(), refreshClients()]);
        }
        soundManager.playSuccess();
        addLog(
          leaveDebt
            ? `Seans qarzga yozib yakunlandi (API ID: ${sessionId})`
            : payAmount !== undefined
            ? `Seans yakunlandi (to'lov: ${formatSum(payAmount)} UZS, API ID: ${sessionId})`
            : `Seans yakunlandi (API ID: ${sessionId})`
        );
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Seansni yakunlashda xatolik";
        setOrdersError(msg);
        return;
      }
    }

    const session = sessions.find((s) => s.id === sessionId);
    if (!session) return;

    const nowIso = new Date().toISOString();

    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== sessionId) return s;
        const nextTotal = s.totalAmount + (s.extraDebt || 0);
        const currentPaid = s.paymentStatus === 'full' ? s.totalAmount : s.depositAmount || 0;
        const due = Math.max(0, nextTotal - currentPaid);
        const applied =
          payAmount !== undefined
            ? Math.min(Math.max(0, payAmount), due)
            : leaveDebt
            ? 0
            : due;
        const nextPaid = currentPaid + applied;
        const nextRemaining = Math.max(0, nextTotal - nextPaid);
        const nextStatus =
          nextRemaining <= 0 ? ('full' as const) : nextPaid > 0 ? ('deposit' as const) : ('postpaid' as const);
        return {
          ...s,
          status: 'completed' as const,
          totalAmount: nextTotal,
          depositAmount: nextPaid,
          paymentStatus: nextStatus,
          extraDebt: 0,
          baseUnpaid: nextRemaining,
          currentDebt: nextRemaining,
          completedAt: nowIso,
        };
      })
    );

    if (session.roomId) {
      const remainingActiveSessions = sessions.filter(
        (s) => s.id !== sessionId && s.roomId === session.roomId && (s.status === 'active' || s.status === 'overtime')
      );
      const remainingGuests = remainingActiveSessions.reduce((acc, s) => acc + (s.guestsCount || 0), 0);
      const hasExclusive = remainingActiveSessions.some((s) => s.isExclusive);
      const room = rooms.find((r) => r.id === session.roomId);
      const capacity = room?.capacity || 7;

      const newStatus: RoomStatus =
        remainingGuests === 0 ? 'free' : (hasExclusive || remainingGuests >= capacity) ? 'busy' : 'partial';

      setRooms((prev) =>
        prev.map((r) =>
          r.id === session.roomId
            ? { ...r, status: newStatus, currentSessionId: remainingActiveSessions[0]?.id || null }
            : r
        )
      );
    }

    soundManager.playSuccess();
    addLog(`Seans yakunlandi: ${session.roomName} (${session.clientName}).`);
  };

  const startBookingSession = async (sessionId: string) => {
    const isServerOrder = isAuthenticated && /^\d+$/.test(sessionId);
    if (isServerOrder) {
      setOrdersError(null);
      try {
        const res = await orderApi.startBooking(sessionId);
        if (!applyOrderMutation(res?.data)) {
          await Promise.all([refreshOrders(), refreshRooms(), refreshClients()]);
        }
        soundManager.playSuccess();
        addLog(`Bron qilingan seans boshlandi (API ID: ${sessionId})`);
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Bronni boshlashda xatolik";
        setOrdersError(msg);
        return;
      }
    }

    const session = sessions.find((s) => s.id === sessionId);
    if (!session) return;

    const nowMs = Date.now();
    const bookedStartIso =
      session.startTime ||
      (session.bookingDate || session.bookingTime
        ? buildBookingIso(session.bookingDate, session.bookingTime)
        : new Date(nowMs).toISOString());
    const bookedStartMs = new Date(bookedStartIso).getTime();
    const actualStartMs = !isNaN(bookedStartMs) ? Math.min(nowMs, bookedStartMs) : nowMs;
    const actualEndMs = actualStartMs + (session.durationHours || 1.5) * 3600000;
    const isAlreadyOvertime = actualEndMs <= nowMs;

    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              status: isAlreadyOvertime ? ('overtime' as const) : ('active' as const),
              type: 'instant' as const,
              startTime: new Date(actualStartMs).toISOString(),
              endTime: new Date(actualEndMs).toISOString(),
            }
          : s
      )
    );

    if (session.roomId) {
      const otherActive = sessions.filter(
        (s) => s.id !== sessionId && s.roomId === session.roomId && (s.status === 'active' || s.status === 'overtime')
      );
      const room = rooms.find((r) => r.id === session.roomId);
      const capacity = room?.capacity || 7;
      const totalGuests = otherActive.reduce((acc, s) => acc + (s.guestsCount || 0), 0) + (session.guestsCount || 0);
      const isBusy = Boolean(session.isExclusive || otherActive.some((s) => s.isExclusive) || totalGuests >= capacity);

      const newStatus: RoomStatus = isBusy ? 'busy' : 'partial';

      setRooms((prev) =>
        prev.map((r) =>
          r.id === session.roomId
            ? { ...r, status: newStatus, currentSessionId: sessionId }
            : r
        )
      );
    }

    soundManager.playSuccess();
    addLog(`Bron qilingan mijoz keldi va seans boshlandi: ${session.roomName} (${session.clientName})`);
  };

  const cancelBooking = async (sessionId: string, reason: string = 'Mijoz kelmadi') => {
    const isServerOrder = isAuthenticated && /^\d+$/.test(sessionId);
    if (isServerOrder) {
      setOrdersError(null);
      try {
        const res = await orderApi.cancel(sessionId);
        if (!applyOrderMutation(res?.data)) {
          await Promise.all([refreshOrders(), refreshRooms(), refreshClients()]);
        }
        soundManager.playSuccess();
        addLog(`Bron bekor qilindi (API ID: ${sessionId})`);
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Bronni bekor qilishda xatolik";
        setOrdersError(msg);
        return;
      }
    }

    const session = sessions.find((s) => s.id === sessionId);
    if (!session) return;

    const nowIso = new Date().toISOString();
    const nowDate = nowIso.slice(0, 10);
    const nowTime = formatTime24(nowIso);
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              status: 'cancelled' as const,
              completedAt: nowIso,
              currentDebt: 0,
              baseUnpaid: 0,
              extraDebt: 0,
            }
          : s
      )
    );
    const cleanDigits = (p?: string) => (p || '').replace(/\D/g, '');
    setClients((prevClients) =>
      prevClients.map((c) => {
        const isMatch =
          (session.clientId && c.id === session.clientId) ||
          (cleanDigits(c.phone) && cleanDigits(c.phone) === cleanDigits(session.phone));
        if (!isMatch) return c;
        return {
          ...c,
          cancelledCount: (c.cancelledCount || 0) + 1,
          cancelledDates: [
            {
              id: session.id,
              date: nowDate,
              time: nowTime,
              bookingDate: session.startTime ? session.startTime.slice(0, 10) : '',
              bookingTime: session.bookingTime || '',
              roomName: session.roomName,
            },
            ...(c.cancelledDates || []),
          ],
        };
      })
    );
    addLog(`DIQQAT: Bron bekor qilindi! (${session.clientName}, sauna: ${session.roomName}, sababi: ${reason})`);
  };

  const updateSession = async (sessionId: string, updates: Partial<Session>) => {
    if (isAuthenticated && /^\d+$/.test(sessionId)) {
      try {
        const payload: Record<string, unknown> = {};
        if (updates.clientName !== undefined) payload.client_name = updates.clientName;
        if (updates.phone !== undefined) payload.client_phone = updates.phone.replace(/\s+/g, '');
        if (updates.roomId !== undefined) payload.room_id = parseInt(String(updates.roomId).replace(/\D/g, ''), 10);
        if (updates.guestsCount !== undefined) payload.person_count = updates.guestsCount;
        if (updates.durationHours !== undefined) payload.duration_hours = updates.durationHours;
        if (updates.isExclusive !== undefined) payload.is_exclusive = updates.isExclusive;
        if (updates.totalAmount !== undefined) payload.price = updates.totalAmount;
        if (updates.depositAmount !== undefined) payload.paid_amount = updates.depositAmount;
        if (updates.notes !== undefined) payload.description = updates.notes;
        if (updates.paymentStatus !== undefined) {
          payload.payment_status =
            updates.paymentStatus === 'full'
              ? 'full_paid'
              : updates.paymentStatus === 'deposit'
              ? 'partial_paid'
              : 'not_paid';
        }
        if (updates.startTime) {
          payload.start_datetime = updates.startTime;
        } else if (updates.bookingDate || updates.bookingTime) {
          payload.booking_datetime = buildBookingIso(updates.bookingDate, updates.bookingTime);
        }
        if (updates.startTime || updates.bookingDate || updates.bookingTime) {
          setRemindedBookingIds((prev) => {
            if (!prev.has(sessionId)) return prev;
            const next = new Set(prev);
            next.delete(sessionId);
            saveLocal('reminded_bookings', Array.from(next));
            return next;
          });
          setSnoozedBookings((prev) => {
            if (!(sessionId in prev)) return prev;
            const next = { ...prev };
            delete next[sessionId];
            saveLocal('snoozed_bookings', next);
            return next;
          });
        }
        if (
          updates.startTime ||
          updates.endTime ||
          updates.durationHours !== undefined
        ) {
          clearEndingReminderState(sessionId);
        }
        const res = await orderApi.update(sessionId, payload);
        if (!applyOrderMutation(res?.data)) {
          await Promise.all([refreshOrders(), refreshRooms(), refreshClients()]);
        }
        soundManager.playSuccess();
        addLog(`Bron ma'lumotlari yangilandi (API ID: ${sessionId})`);
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Bron ma'lumotlarini yangilashda xatolik";
        setOrdersError(msg);
        throw err;
      }
    }

    const existingSession = sessions.find((s) => s.id === sessionId);
    const updatedSession = existingSession ? { ...existingSession, ...updates } : null;
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, ...updates } : s))
    );
    if (existingSession && updatedSession) {
      const cleanDigits = (p?: string) => (p || '').replace(/\D/g, '');
      const oldPaid =
        existingSession.paymentStatus === 'full'
          ? existingSession.totalAmount
          : existingSession.depositAmount || 0;
      const oldUnpaid =
        existingSession.paymentStatus === 'full'
          ? 0
          : Math.max(0, existingSession.totalAmount - oldPaid);
      const newPaid =
        updatedSession.paymentStatus === 'full'
          ? updatedSession.totalAmount
          : updatedSession.depositAmount || 0;
      const newUnpaid =
        updatedSession.paymentStatus === 'full'
          ? 0
          : Math.max(0, updatedSession.totalAmount - newPaid);
      const totalDelta = (updatedSession.totalAmount || 0) - (existingSession.totalAmount || 0);
      const debtDelta = newUnpaid - oldUnpaid;
      const visitDate = updatedSession.startTime
        ? new Date(updatedSession.startTime).toISOString().slice(0, 10)
        : updatedSession.bookingDate && /^\d{4}-\d{2}-\d{2}$/.test(updatedSession.bookingDate)
        ? updatedSession.bookingDate
        : undefined;
      const visitTime = updatedSession.startTime
        ? formatTime24(updatedSession.startTime)
        : updatedSession.bookingTime || undefined;

      setClients((prevClients) =>
        prevClients.map((c) => {
          const isMatch =
            (existingSession.clientId && c.id === existingSession.clientId) ||
            (cleanDigits(c.phone) && cleanDigits(c.phone) === cleanDigits(existingSession.phone));
          if (!isMatch) return c;
          const updatedHistory = (c.visitsHistory || []).map((v) =>
            v.id === sessionId
              ? {
                  ...v,
                  ...(visitDate ? { date: visitDate } : {}),
                  ...(visitTime ? { time: visitTime } : {}),
                  roomName: updatedSession.roomName || v.roomName,
                  guestsCount: updatedSession.guestsCount ?? v.guestsCount,
                  durationHours: updatedSession.durationHours ?? v.durationHours,
                  totalAmount: updatedSession.totalAmount ?? v.totalAmount,
                  paymentStatus:
                    updatedSession.paymentStatus === 'full'
                      ? ('full' as const)
                      : updatedSession.paymentStatus === 'deposit'
                      ? ('deposit' as const)
                      : ('debt' as const),
                  notes: updatedSession.notes ?? v.notes,
                }
              : v
          );
          return {
            ...c,
            name: updates.clientName || c.name,
            phone: updates.phone || c.phone,
            totalSpent: Math.max(0, (c.totalSpent || 0) + totalDelta),
            debtAmount: Math.max(0, (c.debtAmount || 0) + debtDelta),
            ...(visitDate ? { lastVisitDate: visitDate } : {}),
            visitsHistory: updatedHistory,
          };
        })
      );
    }
    const session = sessions.find((s) => s.id === sessionId);
    addLog(`Bron ma'lumotlari yangilandi: ${updates.clientName || session?.clientName} (${updates.roomName || session?.roomName})`);
    soundManager.playSuccess();
  };

  const addBarOrderToSession = async (sessionId: string, orderedItem: BarOrderItem) => {
    if (isAuthenticated && /^\d+$/.test(sessionId) && /^\d+$/.test(orderedItem.productId)) {
      try {
        const res = await orderApi.addBar(sessionId, orderedItem.productId, orderedItem.quantity);
        if (!applyOrderMutation(res?.data)) {
          const [prodRes] = await Promise.all([productsApi.getList(), refreshOrders(), refreshClients()]);
          if (Array.isArray(prodRes?.data)) setProducts(prodRes.data.map(mapBackendProduct));
        }
        soundManager.playSuccess();
        addLog(`Mini-bar buyurtmasi qo'shildi: ${orderedItem.name} (${orderedItem.quantity}x)`);
        return;
      } catch (err) {
        console.warn('Add bar API error:', err);
      }
    }

    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== sessionId) return s;
        const existingIdx = s.barOrders.findIndex((o) => o.productId === orderedItem.productId);
        let updatedOrders = [...s.barOrders];
        if (existingIdx >= 0) {
          updatedOrders[existingIdx] = {
            ...updatedOrders[existingIdx],
            quantity: updatedOrders[existingIdx].quantity + orderedItem.quantity,
          };
        } else {
          updatedOrders.push(orderedItem);
        }

        const addedSum = orderedItem.price * orderedItem.quantity;
        return {
          ...s,
          barOrders: updatedOrders,
          barTotal: s.barTotal + addedSum,
          extraDebt: (s.extraDebt || 0) + addedSum,
        };
      })
    );

    setProducts((prev) =>
      prev.map((p) =>
        p.id === orderedItem.productId
          ? { ...p, stock: Math.max(0, p.stock - orderedItem.quantity) }
          : p
      )
    );

    soundManager.playSuccess();
    addLog(`Mini-bar buyurtmasi qo'shildi: ${orderedItem.name} (${orderedItem.quantity}x)`);
  };

  const addToBlacklist = (clientId: string, reason: string) => {
    if (isAuthenticated && /^\d+$/.test(clientId)) {
      clientApi.blacklist(clientId, reason).then((res) => {
        if (res?.data) {
          const updated = mapBackendClient(res.data);
          setClients((prev) => prev.map((c) => (c.id === clientId ? updated : c)));
        }
        queryClient.invalidateQueries({ queryKey: queryKeys.clientsPaginatedAll });
      }).catch(() => {});
    }
    setClients((prev) =>
      prev.map((c) =>
        c.id === clientId
          ? { ...c, isBlacklisted: true, blacklistReason: reason, status: 'Qora ro\'yxat' }
          : c
      )
    );
    const client = clients.find((c) => c.id === clientId);
    addLog(`DIQQAT: Mijoz qora ro'yxatga kiritildi: ${client?.name || clientId} (Sababi: ${reason})`);
  };

  const removeFromBlacklist = (clientId: string) => {
    if (isAuthenticated && /^\d+$/.test(clientId)) {
      clientApi.unblacklist(clientId).then((res) => {
        if (res?.data) {
          const updated = mapBackendClient(res.data);
          setClients((prev) => prev.map((c) => (c.id === clientId ? updated : c)));
        }
        queryClient.invalidateQueries({ queryKey: queryKeys.clientsPaginatedAll });
      }).catch(() => {});
    }
    setClients((prev) =>
      prev.map((c) =>
        c.id === clientId
          ? {
              ...c,
              isBlacklisted: false,
              blacklistReason: null,
              status: c.visitsCount >= 3 ? 'Doimiy mijoz' : 'Yangi mijoz',
            }
          : c
      )
    );
    const client = clients.find((c) => c.id === clientId);
    addLog(`Mijoz qora ro'yxatdan chiqarildi: ${client?.name || clientId}`);
  };

  const manageClientDebt = async (
    clientId: string,
    action: 'add' | 'pay',
    amount: number,
    note?: string
  ) => {
    const cleanAmount = Math.max(0, Number(amount) || 0);
    if (cleanAmount <= 0) {
      throw new Error("Summa 0 dan katta bo'lishi kerak");
    }

    if (isAuthenticated && /^\d+$/.test(clientId)) {
      const res = await clientApi.manageDebt(clientId, action, cleanAmount, note);
      if (res?.data) {
        const updated = mapBackendClient(res.data);
        setClients((prev) => prev.map((c) => (c.id === clientId ? updated : c)));
      } else {
        await refreshClients();
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.clientsPaginatedAll });
    } else {
      setClients((prev) =>
        prev.map((c) => {
          if (c.id !== clientId) return c;
          const prevDebt = c.debtAmount || 0;
          const nextDebt = action === 'add' ? prevDebt + cleanAmount : Math.max(0, prevDebt - cleanAmount);
          const prefix =
            note && note.trim()
              ? `[${action === 'add' ? 'Qarz +' : "To'lov -"}${formatSum(cleanAmount)}] ${note.trim()}`
              : '';
          return {
            ...c,
            debtAmount: nextDebt,
            notes: prefix ? (c.notes ? `${prefix}\n${c.notes}` : prefix) : c.notes,
          };
        })
      );
    }

    const client = clients.find((c) => c.id === clientId);
    soundManager.playSuccess();
    addLog(
      action === 'add'
        ? `Mijozga qarz yozildi: ${client?.name || clientId} (+${formatSum(cleanAmount)} UZS${note ? `, ${note}` : ''})`
        : `Mijoz qarzini to'ladi: ${client?.name || clientId} (-${formatSum(cleanAmount)} UZS${note ? `, ${note}` : ''})`
    );
  };

  const deleteClient = async (clientId: string) => {
    const target = clients.find((c) => c.id === clientId);
    if (isAuthenticated && /^\d+$/.test(clientId)) {
      await clientApi.delete(clientId);
      queryClient.invalidateQueries({ queryKey: queryKeys.clientsPaginatedAll });
    }
    setClients((prev) => prev.filter((c) => c.id !== clientId));
    setSessions((prev) =>
      prev.some((s) => s.clientId === clientId)
        ? prev.map((s) => (s.clientId === clientId ? { ...s, clientId: undefined } : s))
        : prev
    );
    soundManager.playSuccess();
    addLog(`Mijoz CRM bazadan o'chirildi: ${target?.name || clientId}${target?.phone ? ` (${target.phone})` : ''}`);
  };

  const setRoomStatus = (roomId: string, newStatus: RoomStatus) => {
    setRooms((prev) =>
      prev.map((r) =>
        r.id === roomId
          ? { ...r, status: newStatus, currentSessionId: newStatus === 'free' ? null : r.currentSessionId }
          : r
      )
    );
    const room = rooms.find((r) => r.id === roomId);
    addLog(`Sauna holati o'zgartirildi: ${room?.name} -> ${newStatus.toUpperCase()}`);
    soundManager.playSuccess();
  };

  const addExpense = (expenseData: { category: string; amount: number; note?: string }) => {
    const newExp: Expense = {
      id: 'e_' + Date.now(),
      time: formatTime24(new Date()),
      category: expenseData.category,
      amount: expenseData.amount || 0,
      note: expenseData.note || '',
      author: userRole === 'super_admin' ? 'Super Admin' : 'Dilshod (Administrator)',
    };
    setExpenses((prev) => [newExp, ...prev]);
    if (isAuthenticated) {
      cashierApi.createExpense(expenseData).then((res) => {
        if (res?.data) {
          const saved = mapBackendExpense(res.data);
          setExpenses((prev) => [saved, ...prev.filter((e) => e.id !== newExp.id)]);
        }
        queryClient.invalidateQueries({ queryKey: queryKeys.cashierSummary });
      }).catch(() => {});
    }
    addLog(`Xarajat kiritildi: ${newExp.category} - ${formatSum(newExp.amount)} so'm (${newExp.note})`);
    soundManager.playSuccess();
  };

  const syncMemberDebtLocal = (nextShifts: StaffShiftRecord[]) => {
    const totals = new Map<string, { earned: number; advance: number }>();
    for (const s of nextShifts) {
      const prev = totals.get(s.employeeId) || { earned: 0, advance: 0 };
      totals.set(s.employeeId, {
        earned: prev.earned + (Number(s.earnedAmount) || 0),
        advance: prev.advance + (Number(s.cashAdvance) || 0),
      });
    }
    setStaffMembers((prev) =>
      prev.map((m) => {
        const t = totals.get(m.id);
        const debtAmount = t ? Math.max(0, t.advance - t.earned) : 0;
        return m.debtAmount === debtAmount ? m : { ...m, debtAmount };
      })
    );
  };

  const recalculateCurrentMonthShiftsLocal = (
    nextBonusConfig: StaffBonusConfig,
    overrideMember?: { id: string; hourlyRate: number }
  ) => {
    const currentMonth = new Date().toISOString().slice(0, 7);
    const nextShifts = staffShifts.map((shift) => {
      if (!shift.date.startsWith(currentMonth)) return shift;
      const rate =
        overrideMember && shift.employeeId === overrideMember.id
          ? overrideMember.hourlyRate
          : shift.hourlyRate || defaultStaffHourlyRate;
      const breakdown = calculateShiftBreakdown(
        shift.checkInTime,
        shift.checkOutTime,
        shift.breakHours,
        rate,
        nextBonusConfig
      );
      const advance = Math.round(Number(shift.cashAdvance) || 0);
      return {
        ...shift,
        hourlyRate: rate,
        regularHours: breakdown.regularHours,
        bonusHours: breakdown.bonusHours,
        totalWorkHours: breakdown.netHours,
        bonusHourlyRate: nextBonusConfig.enabled ? nextBonusConfig.bonusHourlyRate : undefined,
        earnedAmount: breakdown.totalEarned,
        balance: breakdown.totalEarned - advance,
        debtAmount: Math.max(0, advance - breakdown.totalEarned),
      };
    });
    setStaffShifts(nextShifts);
    syncMemberDebtLocal(nextShifts);
  };

  // Staff & Payroll Management Methods
  const setDefaultStaffHourlyRate = (rate: number) => {
    setDefaultStaffHourlyRateState(rate);
    saveLocal('staff_hourly_rate', rate);
    if (isAuthenticated) {
      settingsApi
        .updatePayroll({ defaultHourlyRate: rate })
        .then(() => {
          queryClient.invalidateQueries({ queryKey: queryKeys.payroll });
          queryClient.invalidateQueries({ queryKey: queryKeys.staffShifts });
          queryClient.invalidateQueries({ queryKey: queryKeys.staffMembers });
        })
        .catch(() => {});
    }
    addLog(`Xodimlarning soatlik stavkasi yangilandi: ${formatSum(rate)} so'm/soat`);
    soundManager.playSuccess();
  };

  const setStaffBonusConfig = (config: StaffBonusConfig) => {
    setStaffBonusConfigState(config);
    saveLocal('staff_bonus_config', config);
    recalculateCurrentMonthShiftsLocal(config);
    if (isAuthenticated) {
      settingsApi
        .updatePayroll({ bonusConfig: config })
        .then(() => {
          queryClient.invalidateQueries({ queryKey: queryKeys.payroll });
          queryClient.invalidateQueries({ queryKey: queryKeys.staffShifts });
          queryClient.invalidateQueries({ queryKey: queryKeys.staffMembers });
        })
        .catch(() => {});
    }
    addLog(
      config.enabled
        ? `Super Admin tomonidan xodimlarning bonus stavkasi yangilandi (${config.startTime}-${config.endTime}: ${formatSum(config.bonusHourlyRate)} so'm/soat)`
        : "Super Admin tomonidan xodimlarning tungi bonus stavkasi o'chirildi"
    );
    soundManager.playSuccess();
  };

  const addStaffMember = (memberData: Omit<StaffMember, 'id'>) => {
    const newMember: StaffMember = {
      ...memberData,
      id: `emp_${Date.now()}`,
      hourlyRate: memberData.hourlyRate || defaultStaffHourlyRate,
    };
    setStaffMembers((prev) => [newMember, ...prev]);
    if (isAuthenticated) {
      staffApi.createMember(newMember).then((res) => {
        if (res?.data) {
          const saved = mapBackendStaffMember(res.data);
          setStaffMembers((prev) => [saved, ...prev.filter((m) => m.id !== newMember.id)]);
        }
      }).catch(() => {});
    }
    addLog(`Yangi xodim qo'shildi: ${newMember.name} (${newMember.role})`);
    soundManager.playSuccess();
    return newMember;
  };

  const updateStaffMember = (id: string, updates: Partial<StaffMember>) => {
    setStaffMembers((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...updates } : m))
    );
    if (updates.hourlyRate !== undefined) {
      recalculateCurrentMonthShiftsLocal(staffBonusConfig, {
        id,
        hourlyRate: Number(updates.hourlyRate) || defaultStaffHourlyRate,
      });
    }
    if (isAuthenticated && /^\d+$/.test(id)) {
      staffApi
        .updateMember(id, updates)
        .then(() => {
          if (updates.hourlyRate !== undefined) {
            queryClient.invalidateQueries({ queryKey: queryKeys.staffShifts });
            queryClient.invalidateQueries({ queryKey: queryKeys.staffMembers });
          }
        })
        .catch(() => {});
    }
    addLog(`Xodim ma'lumotlari tahrirlandi (ID: ${id})`);
    soundManager.playSuccess();
  };

  const deleteStaffMember = async (id: string) => {
    const target = staffMembers.find((m) => m.id === id);
    if (isAuthenticated && /^\d+$/.test(id)) {
      await staffApi.deleteMember(id);
    }
    setStaffMembers((prev) => prev.filter((m) => m.id !== id));
    setStaffShifts((prev) => prev.filter((s) => s.employeeId !== id));
    addLog(`Xodim o'chirildi: ${target?.name || id}`);
    soundManager.playSuccess();
  };

  const addStaffShift = (
    shiftData: Omit<StaffShiftRecord, 'id' | 'totalWorkHours' | 'earnedAmount' | 'balance' | 'debtAmount' | 'createdAt'>,
    syncToCashier: boolean = true
  ): StaffShiftRecord => {
    const rate = shiftData.hourlyRate || defaultStaffHourlyRate;
    const breakdown = calculateShiftBreakdown(
      shiftData.checkInTime,
      shiftData.checkOutTime,
      shiftData.breakHours,
      rate,
      staffBonusConfig
    );
    const earned = breakdown.totalEarned;
    const advance = Math.round(Number(shiftData.cashAdvance) || 0);
    const bal = earned - advance;
    const debt = Math.max(0, advance - earned);

    const newShift: StaffShiftRecord = {
      ...shiftData,
      id: `shift_${Date.now()}`,
      regularHours: breakdown.regularHours,
      bonusHours: breakdown.bonusHours,
      totalWorkHours: breakdown.netHours,
      hourlyRate: rate,
      bonusHourlyRate: staffBonusConfig.enabled ? staffBonusConfig.bonusHourlyRate : undefined,
      earnedAmount: earned,
      cashAdvance: advance,
      balance: bal,
      debtAmount: debt,
      createdAt: new Date().toISOString(),
    };

    const nextShifts = [newShift, ...staffShifts];
    setStaffShifts(nextShifts);
    syncMemberDebtLocal(nextShifts);
    if (isAuthenticated && /^\d+$/.test(shiftData.employeeId)) {
      staffApi.createShift(shiftData, syncToCashier).then((res) => {
        if (res?.data) {
          const saved = mapBackendStaffShift(res.data);
          setStaffShifts((prev) => [saved, ...prev.filter((s) => s.id !== newShift.id)]);
          queryClient.invalidateQueries({ queryKey: queryKeys.staffMembers });
          if (advance > 0 && syncToCashier) {
            queryClient.invalidateQueries({ queryKey: queryKeys.cashierAll });
          }
        }
      }).catch(() => {});
    }
    addLog(`Xodim smenasi qayd etildi: ${shiftData.employeeName} (${shiftData.date}, ${breakdown.netHours} soat: ${breakdown.regularHours}h kunduzgi, ${breakdown.bonusHours}h bonus, ${formatSum(earned)} so'm)`);
    soundManager.playSuccess();

    if (advance > 0 && syncToCashier) {
      addExpense({
        category: 'Xodimlarga avans / ish haqi',
        amount: advance,
        note: `${shiftData.employeeName} ga berilgan avans (${shiftData.date})`,
      });
    }

    return newShift;
  };

  const updateStaffShift = (id: string, updates: Partial<StaffShiftRecord>) => {
    const nextShifts = staffShifts.map((shift) => {
      if (shift.id !== id) return shift;
      const merged = { ...shift, ...updates };
      const rate = merged.hourlyRate || defaultStaffHourlyRate;
      const breakdown = calculateShiftBreakdown(
        merged.checkInTime,
        merged.checkOutTime,
        merged.breakHours,
        rate,
        staffBonusConfig
      );
      const earned = breakdown.totalEarned;
      const advance = Math.round(Number(merged.cashAdvance) || 0);
      const bal = earned - advance;
      return {
        ...merged,
        regularHours: breakdown.regularHours,
        bonusHours: breakdown.bonusHours,
        totalWorkHours: breakdown.netHours,
        hourlyRate: rate,
        bonusHourlyRate: staffBonusConfig.enabled ? staffBonusConfig.bonusHourlyRate : undefined,
        earnedAmount: earned,
        cashAdvance: advance,
        balance: bal,
        debtAmount: Math.max(0, advance - earned),
      };
    });
    setStaffShifts(nextShifts);
    syncMemberDebtLocal(nextShifts);
    if (isAuthenticated && /^\d+$/.test(id)) {
      staffApi
        .updateShift(id, updates)
        .then(() => {
          queryClient.invalidateQueries({ queryKey: queryKeys.staffMembers });
        })
        .catch(() => {});
    }
    addLog(`Xodim smenasi yangilandi (ID: ${id})`);
    soundManager.playSuccess();
  };

  const deleteStaffShift = (id: string) => {
    const nextShifts = staffShifts.filter((s) => s.id !== id);
    setStaffShifts(nextShifts);
    syncMemberDebtLocal(nextShifts);
    if (isAuthenticated && /^\d+$/.test(id)) {
      staffApi
        .deleteShift(id)
        .then(() => {
          queryClient.invalidateQueries({ queryKey: queryKeys.staffMembers });
        })
        .catch(() => {});
    }
    addLog(`Xodim smenasi o'chirildi (ID: ${id})`);
    soundManager.playSuccess();
  };

  return (
    <AppContext.Provider
      value={{
        isDarkMode,
        setIsDarkMode,
        toggleDarkMode: () => setIsDarkMode((prev) => !prev),
        soundEnabled,
        toggleSound: () => setSoundEnabled((prev) => !prev),
        userRole,
        setUserRole,
        currentTab,
        setCurrentTab,

        tariffs,
        setTariffs,
        rooms,
        refreshRooms,
        setRoomStatus,
        clients,
        setClients,
        findClientByPhone,
        addToBlacklist,
        removeFromBlacklist,
        manageClientDebt,
        deleteClient,
        products,
        setProducts,
        addProduct,
        updateProductStock,
        sessions,
        isOrdersLoading,
        ordersError,
        refreshOrders,
        addSession,
        extendSessionTime,
        addSessionCharge,
        paySessionDebt,
        finishSession,
        startBookingSession,
        cancelBooking,
        updateSession,
        addBarOrderToSession,
        expenses,
        addExpense,
        actionLogs,
        addLog,

        staffMembers,
        setStaffMembers,
        staffShifts,
        setStaffShifts,
        defaultStaffHourlyRate,
        setDefaultStaffHourlyRate,
        staffBonusConfig,
        setStaffBonusConfig,
        addStaffMember,
        updateStaffMember,
        deleteStaffMember,
        addStaffShift,
        updateStaffShift,
        deleteStaffShift,

        activeReceiptSession,
        setActiveReceiptSession,
        activeBarOrderSession,
        setActiveBarOrderSession,
        activeBookingReminder,
        dismissBookingReminder: (confirmed?: boolean) => {
          if (activeBookingReminder) {
            const id = activeBookingReminder.id;
            if (confirmed) {
              setRemindedBookingIds((prev) => {
                const next = new Set(prev).add(id);
                saveLocal('reminded_bookings', Array.from(next));
                return next;
              });
              setSnoozedBookings((prev) => {
                if (!(id in prev)) return prev;
                const next = { ...prev };
                delete next[id];
                saveLocal('snoozed_bookings', next);
                return next;
              });
              addLog(
                `Bron eslatmasi: "${activeBookingReminder.clientName}" (${activeBookingReminder.phone}) ogohlantirildi.`
              );
            } else {
              const nextTime = Date.now() + 5 * 60 * 1000;
              setSnoozedBookings((prev) => {
                const next = { ...prev, [id]: nextTime };
                saveLocal('snoozed_bookings', next);
                return next;
              });
            }
          }
          setActiveBookingReminder(null);
        },
        activeSessionEndingReminder,
        dismissSessionEndingReminder: (confirmed?: boolean) => {
          if (activeSessionEndingReminder) {
            const id = activeSessionEndingReminder.id;
            if (confirmed) {
              setAcknowledgedEndingIds((prev) => {
                const next = new Set(prev).add(id);
                saveLocal('ack_ending_sessions', Array.from(next));
                return next;
              });
              setSnoozedEndingSessions((prev) => {
                if (!(id in prev)) return prev;
                const next = { ...prev };
                delete next[id];
                saveLocal('snoozed_ending_sessions', next);
                return next;
              });
              addLog(
                `Seans yakunlanishi eslatmasi tasdiqlandi: "${activeSessionEndingReminder.clientName}" (${activeSessionEndingReminder.roomName}).`
              );
            } else {
              const nextTime = Date.now() + 5 * 60 * 1000;
              setSnoozedEndingSessions((prev) => {
                const next = { ...prev, [id]: nextTime };
                saveLocal('snoozed_ending_sessions', next);
                return next;
              });
            }
          }
          setActiveSessionEndingReminder(null);
        },
        isShiftModalOpen,
        setIsShiftModalOpen,
        quickRegPrefill,
        setQuickRegPrefill,
        resetAllData,
        autoPersist,
        setAutoPersist,
        isSidebarCollapsed,
        setIsSidebarCollapsed,
        toggleSidebar,
        isMobileSidebarOpen,
        setIsMobileSidebarOpen,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export const useApp = () => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
};
