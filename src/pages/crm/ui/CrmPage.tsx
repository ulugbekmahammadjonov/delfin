import React, { useState, useEffect } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { useApp, useAuth } from '@/app/providers';
import { clientApi, mapBackendClient, queryClient, queryKeys } from '@/shared/api';
import { Client } from '@/shared/types';
import { formatTime24, formatSum, formatDateDDMMYYYY } from '@/shared/utils/dateUtils';
import { FormattedNumberInput } from '@/shared/ui/FormattedNumberInput';
import {
  Users,
  Award,
  ShieldAlert,
  ShieldCheck,
  Search,
  X,
  Eye,
  Calendar,
  Phone,
  AlertTriangle,
  Clock,
  CreditCard,
  UserCheck,
  FileText,
  DollarSign,
  TrendingUp,
  PlusCircle,
  CheckCircle2,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Trash2,
} from 'lucide-react';

export default function CrmView() {
  const { clients, addToBlacklist, removeFromBlacklist, manageClientDebt, deleteClient } = useApp();
  const { isAuthenticated } = useAuth();

  // Filter tabs: 'all' | 'bonus_eligible' | 'most_visits' | 'debtors' | 'blacklist'
  const [activeTab, setActiveTab] = useState<'all' | 'bonus_eligible' | 'most_visits' | 'debtors' | 'blacklist'>('all');
  const [search, setSearch] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');

  // Date filter state: specific date string YYYY-MM-DD
  const [selectedDate, setSelectedDate] = useState<string>('');

  // Server-side pagination state (cached via React Query)
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  // Modals state
  const [detailClient, setDetailClient] = useState<Client | null>(null);
  const [selectedClientForBlacklist, setSelectedClientForBlacklist] = useState<Client | null>(null);
  const [blacklistReasonInput, setBlacklistReasonInput] = useState<string>('');
  const [debtModal, setDebtModal] = useState<{ client: Client; action: 'add' | 'pay' } | null>(null);
  const [debtAmountInput, setDebtAmountInput] = useState<number>(0);
  const [debtNoteInput, setDebtNoteInput] = useState<string>('');
  const [isDebtSubmitting, setIsDebtSubmitting] = useState<boolean>(false);
  const [debtError, setDebtError] = useState<string | null>(null);
  const [clientToDelete, setClientToDelete] = useState<Client | null>(null);
  const [isDeletingClient, setIsDeletingClient] = useState<boolean>(false);
  const [deleteClientError, setDeleteClientError] = useState<string | null>(null);

  // Debounce search query
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  // Reset to page 1 when filters or page size change
  useEffect(() => {
    setPage(1);
  }, [activeTab, debouncedSearch, selectedDate, pageSize]);

  const queryParams = {
    page,
    pageSize,
    search: debouncedSearch,
    tab: activeTab,
    date: selectedDate,
  };

  const {
    data: pagedPayload,
    isFetching: isLoadingPage,
    isPlaceholderData,
    error: queryError,
    refetch: refetchPage,
  } = useQuery({
    queryKey: queryKeys.clientsPaginated(queryParams),
    queryFn: async ({ signal }) => {
      const res = await clientApi.getPaginatedList(queryParams, signal);
      const payload = res?.data;
      if (!payload || !Array.isArray(payload.results)) {
        return {
          results: [] as Client[],
          count: 0,
          page: 1,
          page_size: pageSize,
          total_pages: 1,
          has_next: false,
          has_prev: false,
          stats: null,
        };
      }
      return {
        ...payload,
        results: payload.results.map(mapBackendClient),
      };
    },
    enabled: isAuthenticated,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });

  const pagedClients = pagedPayload?.results ?? [];
  const totalCount = Number(pagedPayload?.count) || 0;
  const totalPages = Math.max(1, Number(pagedPayload?.total_pages) || 1);
  const serverStats = pagedPayload?.stats ?? null;
  const pageError = queryError instanceof Error ? queryError.message : null;

  useEffect(() => {
    if (
      !isPlaceholderData &&
      !isLoadingPage &&
      pagedPayload?.page &&
      pagedPayload.page !== page
    ) {
      setPage(pagedPayload.page);
    }
  }, [isPlaceholderData, isLoadingPage, pagedPayload?.page, page]);

  // Keep open detail modal synced with fresh data
  useEffect(() => {
    if (detailClient) {
      const source = isAuthenticated ? pagedClients : clients;
      const fresh = source.find((c) => c.id === detailClient.id) || clients.find((c) => c.id === detailClient.id);
      if (fresh) setDetailClient(fresh);
    }
  }, [clients, pagedClients, isAuthenticated]);

  const openDebtModal = (client: Client, action: 'add' | 'pay') => {
    setDebtModal({ client, action });
    setDebtAmountInput(action === 'pay' ? Math.round(client.debtAmount || 0) : 0);
    setDebtNoteInput('');
    setDebtError(null);
  };

  const handleConfirmDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!debtModal) return;
    if (debtAmountInput <= 0) {
      setDebtError("Summa 0 dan katta bo'lishi kerak");
      return;
    }
    setIsDebtSubmitting(true);
    setDebtError(null);
    try {
      await manageClientDebt(
        debtModal.client.id,
        debtModal.action,
        debtAmountInput,
        debtNoteInput.trim()
      );
      setDebtModal(null);
      queryClient.invalidateQueries({ queryKey: queryKeys.clientsPaginatedAll });
    } catch (err) {
      setDebtError(err instanceof Error ? err.message : "Amalni bajarishda xatolik");
    } finally {
      setIsDebtSubmitting(false);
    }
  };

  // Fallback client-side filtering (used when not authenticated / demo mode)
  const checkClientDate = (c: Client): boolean => {
    if (!selectedDate) return true;
    const matchLastVisit = c.lastVisitDate === selectedDate;
    const matchHistory = Array.isArray(c.visitsHistory) && c.visitsHistory.some((v) => v.date === selectedDate);
    const matchRegistered = c.registeredDate === selectedDate;
    return matchLastVisit || matchHistory || matchRegistered;
  };

  const localFilteredClients = !isAuthenticated
    ? clients
        .filter((c) => {
          const q = debouncedSearch.toLowerCase().trim();
          const matchSearch =
            !q ||
            c.name.toLowerCase().includes(q) ||
            c.phone.replace(/\D/g, '').includes(q.replace(/\D/g, '')) ||
            c.phone.includes(q);
          if (!matchSearch) return false;
          if (!checkClientDate(c)) return false;
          if (activeTab === 'bonus_eligible') return c.visitsCount % 9 === 8 && !c.isBlacklisted;
          if (activeTab === 'most_visits') return c.visitsCount >= 5 && !c.isBlacklisted;
          if (activeTab === 'blacklist') return c.isBlacklisted;
          if (activeTab === 'debtors') return (c.debtAmount || 0) > 0;
          return true;
        })
        .sort((a, b) => {
          if (activeTab === 'bonus_eligible' || activeTab === 'most_visits') {
            return b.visitsCount - a.visitsCount;
          }
          if (activeTab === 'debtors') {
            return (b.debtAmount || 0) - (a.debtAmount || 0);
          }
          return 0;
        })
    : [];

  // Counts for tabs & KPI cards
  const allCount = isAuthenticated && serverStats ? serverStats.all : clients.length;
  const bonusEligibleCount =
    isAuthenticated && serverStats
      ? serverStats.bonus_eligible
      : clients.filter((c) => c.visitsCount % 9 === 8 && !c.isBlacklisted).length;
  const mostVisitsCount =
    isAuthenticated && serverStats
      ? serverStats.most_visits
      : clients.filter((c) => c.visitsCount >= 5 && !c.isBlacklisted).length;
  const blacklistCount =
    isAuthenticated && serverStats
      ? serverStats.blacklist
      : clients.filter((c) => c.isBlacklisted).length;
  const debtorsCount =
    isAuthenticated && serverStats
      ? serverStats.debtors
      : clients.filter((c) => (c.debtAmount || 0) > 0).length;
  const totalDebtSum =
    isAuthenticated && serverStats
      ? serverStats.total_debt_sum
      : clients.reduce((acc, c) => acc + (c.debtAmount || 0), 0);

  const effectiveTotalCount = isAuthenticated ? totalCount : localFilteredClients.length;
  const effectiveTotalPages = isAuthenticated
    ? totalPages
    : Math.max(1, Math.ceil(localFilteredClients.length / pageSize));
  const safePage = Math.min(page, effectiveTotalPages);
  const displayedClients = isAuthenticated
    ? pagedClients
    : localFilteredClients.slice((safePage - 1) * pageSize, safePage * pageSize);

  const rangeStart = effectiveTotalCount === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(effectiveTotalCount, safePage * pageSize);

  const getPageNumbers = (): Array<number | 'ellipsis'> => {
    if (effectiveTotalPages <= 7) {
      return Array.from({ length: effectiveTotalPages }, (_, i) => i + 1);
    }
    const items: Array<number | 'ellipsis'> = [1];
    if (safePage > 3) items.push('ellipsis');
    const start = Math.max(2, safePage - 1);
    const end = Math.min(effectiveTotalPages - 1, safePage + 1);
    for (let i = start; i <= end; i++) items.push(i);
    if (safePage < effectiveTotalPages - 2) items.push('ellipsis');
    items.push(effectiveTotalPages);
    return items;
  };

  const handleConfirmDeleteClient = async () => {
    if (!clientToDelete) return;
    setIsDeletingClient(true);
    setDeleteClientError(null);
    try {
      await deleteClient(clientToDelete.id);
      if (detailClient && detailClient.id === clientToDelete.id) {
        setDetailClient(null);
      }
      setClientToDelete(null);
    } catch (err) {
      setDeleteClientError(err instanceof Error ? err.message : "Mijozni o'chirishda xatolik");
    } finally {
      setIsDeletingClient(false);
    }
  };

  const handleConfirmBlacklist = () => {
    if (!selectedClientForBlacklist || !blacklistReasonInput.trim()) return;
    const targetId = selectedClientForBlacklist.id;
    const reason = blacklistReasonInput.trim();
    addToBlacklist(targetId, reason);
    queryClient.setQueriesData<any>({ queryKey: queryKeys.clientsPaginatedAll }, (old: any) => {
      if (!old || !Array.isArray(old.results)) return old;
      return {
        ...old,
        results: old.results.map((c: Client) =>
          c.id === targetId
            ? { ...c, isBlacklisted: true, blacklistReason: reason, status: "Qora ro'yxat" }
            : c
        ),
      };
    });
    if (detailClient && detailClient.id === targetId) {
      setDetailClient({
        ...detailClient,
        isBlacklisted: true,
        blacklistReason: reason,
        status: "Qora ro'yxat",
      });
    }
    setSelectedClientForBlacklist(null);
    setBlacklistReasonInput('');
  };

  const handleRemoveBlacklistDirect = (clientId: string) => {
    removeFromBlacklist(clientId);
    queryClient.setQueriesData<any>({ queryKey: queryKeys.clientsPaginatedAll }, (old: any) => {
      if (!old || !Array.isArray(old.results)) return old;
      return {
        ...old,
        results: old.results.map((c: Client) =>
          c.id === clientId
            ? {
                ...c,
                isBlacklisted: false,
                blacklistReason: null,
                status: c.visitsCount >= 3 ? 'Doimiy mijoz' : 'Yangi mijoz',
              }
            : c
        ),
      };
    });
    if (detailClient && detailClient.id === clientId) {
      setDetailClient({
        ...detailClient,
        isBlacklisted: false,
        blacklistReason: null,
        status: detailClient.visitsCount >= 3 ? 'Doimiy mijoz' : 'Yangi mijoz',
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-6 h-6 text-sky-500" />
            Mijozlar Bazasi (CRM)
          </h1>
        </div>
      </div>

      {/* Top Banner & KPI Cards */}
      {/*
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div
          onClick={() => setActiveTab('all')}
          className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
            activeTab === 'all'
              ? 'bg-white dark:bg-slate-900 border-sky-500 ring-2 ring-sky-500/20 shadow-md'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-sm hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Jami mijozlar</span>
            <div className="w-8 h-8 rounded-xl bg-sky-100 dark:bg-sky-950/80 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <span className="text-xl font-black text-slate-900 dark:text-white block">
            {allCount} nafar
          </span>
          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">Doimiy baza</span>
        </div>

        <div
          onClick={() => setActiveTab('bonus_eligible')}
          className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
            activeTab === 'bonus_eligible'
              ? 'bg-amber-500/10 dark:bg-amber-950/40 border-amber-500 ring-2 ring-amber-500/30 shadow-md'
              : 'bg-gradient-to-br from-amber-50/60 to-yellow-50/40 dark:from-amber-950/30 dark:to-slate-900 border-amber-200 dark:border-amber-800/60 shadow-sm hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-amber-800 dark:text-amber-300">9-Tashrif Bonusi</span>
            <div className="w-8 h-8 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center text-sm font-black shadow-xs">
              🎁
            </div>
          </div>
          <span className="text-xl font-black text-amber-600 dark:text-amber-400 block">
            {bonusEligibleCount} nafar
          </span>
          <span className="text-[10px] text-amber-700 dark:text-amber-400 font-extrabold animate-pulse">
            8 ta kelgan (Bonus tayyor)
          </span>
        </div>

        <div
          onClick={() => setActiveTab('most_visits')}
          className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
            activeTab === 'most_visits'
              ? 'bg-white dark:bg-slate-900 border-amber-500 ring-2 ring-amber-500/20 shadow-md'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-sm hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Eng faol</span>
            <div className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-amber-950/80 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Award className="w-4 h-4" />
            </div>
          </div>
          <span className="text-xl font-black text-amber-600 dark:text-amber-400 block">
            {mostVisitsCount} nafar
          </span>
          <span className="text-[10px] text-slate-500 dark:text-slate-400">5+ marta tashrif</span>
        </div>

        <div
          onClick={() => setActiveTab('debtors')}
          className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
            activeTab === 'debtors'
              ? 'bg-white dark:bg-slate-900 border-rose-500 ring-2 ring-rose-500/20 shadow-md'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-sm hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Qarzdorlar</span>
            <div className="w-8 h-8 rounded-xl bg-rose-100 dark:bg-rose-950/80 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <span className="text-xl font-black text-rose-600 dark:text-rose-400 block">
            {debtorsCount} nafar
          </span>
          <span className="text-[10px] text-rose-600 dark:text-rose-400 font-bold font-mono truncate block">
            {formatSum(totalDebtSum)} UZS
          </span>
        </div>

        <div
          onClick={() => setActiveTab('blacklist')}
          className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
            activeTab === 'blacklist'
              ? 'bg-white dark:bg-slate-900 border-rose-700 ring-2 ring-rose-700/20 shadow-md'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-sm hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Qora ro'yxat</span>
            <div className="w-8 h-8 rounded-xl bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-400 flex items-center justify-center">
              <ShieldAlert className="w-4 h-4" />
            </div>
          </div>
          <span className="text-xl font-black text-rose-700 dark:text-rose-400 block">
            {blacklistCount} nafar
          </span>
          <span className="text-[10px] text-slate-500 dark:text-slate-400">Taqiqlangan</span>
        </div>
      </div>
      */}

      {/* Filter Tabs & Search & Date Filter Controls */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center flex-wrap gap-x-5 gap-y-2 text-xs font-semibold border-b border-slate-200 dark:border-slate-800">
            {(
              [
                { id: 'all', label: 'Barchasi', count: allCount },
                { id: 'bonus_eligible', label: '9-tashrif bonusi', count: bonusEligibleCount },
                { id: 'most_visits', label: "Eng ko'p kelganlar", count: mostVisitsCount },
                { id: 'debtors', label: "Qarz bo'lganlar", count: debtorsCount },
                { id: 'blacklist', label: "Qora ro'yxat", count: blacklistCount },
              ] as const
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`pb-2.5 px-1 whitespace-nowrap inline-flex items-center gap-1.5 border-b-2 transition-colors ${
                    isActive
                      ? 'border-sky-500 text-sky-600 dark:text-sky-400 font-bold'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                      isActive
                        ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400 font-bold'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search */}
          <div className="relative min-w-[260px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ism yoki tel raqam bilan qidirish..."
              className="w-full pl-9 pr-8 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500 font-medium"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Date Filter Bar: Specific day */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-sky-500" />
              <span>Sana bo'yicha filter:</span>
            </span>

            <div className="relative flex items-center">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="text-xs py-1.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500 font-semibold"
              />
              {selectedDate && (
                <button
                  type="button"
                  onClick={() => setSelectedDate('')}
                  className="ml-1.5 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  title="Sanani tozalash"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {selectedDate && (
              <span className="text-[11px] font-bold text-sky-700 dark:text-sky-300 bg-sky-100 dark:bg-sky-950/70 px-2.5 py-1 rounded-lg border border-sky-300 dark:border-sky-800 flex items-center gap-1">
                <span>📅</span>
                <span>{selectedDate} kungi tashriflar</span>
              </span>
            )}
          </div>

          {/* Filter Result Counter */}
          <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 ml-auto flex items-center gap-1.5">
            {isLoadingPage && <Loader2 className="w-3.5 h-3.5 text-sky-500 animate-spin" />}
            <span>Natija:</span>
            <span className="font-mono text-sky-600 dark:text-sky-400 font-black">
              {effectiveTotalCount} ta mijoz
            </span>
            {(selectedDate || activeTab !== 'all' || search) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedDate('');
                  setActiveTab('all');
                  setSearch('');
                }}
                className="ml-1 text-[10px] text-rose-500 hover:underline font-bold"
              >
                Filtrlarni tozalash
              </button>
            )}
          </div>
        </div>
      </div>

      {pageError && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center justify-between gap-2">
          <span>{pageError}</span>
          <button
            type="button"
            onClick={() => refetchPage()}
            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-500"
          >
            Qayta urinish
          </button>
        </div>
      )}

      {/* Clients Table View */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="relative">
          {isLoadingPage && displayedClients.length > 0 && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/65 dark:bg-slate-900/65 backdrop-blur-[1px] transition-opacity">
              <div className="px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                <Loader2 className="w-4 h-4 text-sky-500 animate-spin" />
                <span>Yuklanmoqda...</span>
              </div>
            </div>
          )}
          <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px] tracking-wider">
                <th className="py-3.5 px-4">Mijoz</th>
                <th className="py-3.5 px-4 text-center">1 Yillik Tashrif</th>
                <th className="py-3.5 px-4">Jami Xarid</th>
                <th className="py-3.5 px-4">Bonus (9-tashrif)</th>
                <th className="py-3.5 px-4">Qarzdorlik</th>
                <th className="py-3.5 px-4">Holati</th>
                <th className="py-3.5 px-4 text-right">Amallar</th>
              </tr>
            </thead>
            <tbody
              className={`divide-y divide-slate-100 dark:divide-slate-800/60 font-medium transition-opacity ${
                isLoadingPage ? 'opacity-50 pointer-events-none' : ''
              }`}
            >
              {isLoadingPage && displayedClients.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold">
                      <Loader2 className="w-4 h-4 text-sky-500 animate-spin" />
                      <span>Mijozlar yuklanmoqda...</span>
                    </div>
                  </td>
                </tr>
              ) : displayedClients.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400 space-y-2">
                    <span className="text-2xl block">🔍</span>
                    <p className="font-semibold text-slate-600 dark:text-slate-300">
                      Belgilangan filtrlar bo'yicha hech qanday mijoz topilmadi.
                    </p>
                    {(selectedDate || activeTab !== 'all' || search) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDate('');
                          setActiveTab('all');
                          setSearch('');
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 font-bold border border-sky-200 dark:border-sky-800 hover:bg-sky-100 transition-colors inline-block text-xs mt-1"
                      >
                        Filtrlarni bekor qilish
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                displayedClients.map((client) => {
                  const isBlack = client.isBlacklisted;
                  const isVip = client.visitsCount >= 5 && !isBlack;
                  const hasDebt = (client.debtAmount || 0) > 0;

                  return (
                    <tr
                      key={client.id}
                      className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors ${
                        isBlack ? 'bg-rose-50/30 dark:bg-rose-950/20' : hasDebt ? 'bg-amber-50/20 dark:bg-amber-950/10' : ''
                      }`}
                    >
                      {/* Name & Phone */}
                      <td className="py-3.5 px-4">
                        <div>
                          <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <span>{client.name}</span>
                            {isVip && <span className="text-xs">👑</span>}
                          </div>
                          <span className="text-xs font-mono font-semibold text-slate-500 dark:text-slate-300 whitespace-nowrap block mt-0.5">
                            {client.phone}
                          </span>
                        </div>
                      </td>

                      {/* Visits Count */}
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <span
                            className={`inline-block whitespace-nowrap px-2.5 py-0.5 rounded-full font-black text-xs ${
                              client.visitsCount >= 10
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                : client.visitsCount >= 5
                                ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {client.visitsCount} marta
                          </span>
                          {(client.cancelledCount || 0) > 0 && (
                            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                              Bekor: {client.cancelledCount} marta
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Total Spent */}
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {formatSum(client.totalSpent)} UZS
                      </td>

                      {/* Bonus (9-tashrif loyallik) */}
                      <td className="py-3.5 px-4">
                        {(() => {
                          const cycle = client.visitsCount % 9;
                          const isEligible = cycle === 8;
                          if (isEligible) {
                            return (
                              <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-900 shadow-xs flex items-center gap-1 w-max animate-pulse">
                                <span>🎁</span>
                                <span>9-tashrif BONUS</span>
                              </span>
                            );
                          }
                          return (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                                <span>{cycle}/8</span>
                                <span className="text-[10px] text-slate-400 font-normal">
                                  ({8 - cycle} ta qoldi)
                                </span>
                              </div>
                              <div className="w-20 bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                                <div
                                  className="bg-amber-500 h-full rounded-full transition-all"
                                  style={{ width: `${(cycle / 8) * 100}%` }}
                                ></div>
                              </div>
                            </div>
                          );
                        })()}
                      </td>

                      {/* Debt */}
                      <td className="py-3.5 px-4 font-mono">
                        {hasDebt ? (
                          <span className="px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 font-bold flex items-center gap-1 w-max">
                            <AlertTriangle className="w-3 h-3 text-rose-600" />
                            {formatSum(client.debtAmount)} UZS
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[11px]">Qarzi yo'q</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-block whitespace-nowrap px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                            isBlack
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 border-rose-300 dark:border-rose-800'
                              : client.status === 'Doimiy mijoz'
                              ? 'bg-sky-100 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300 border-sky-300 dark:border-sky-800'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {client.status}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailClient(client)}
                            className="px-2.5 py-1.5 rounded-xl font-bold text-sky-600 hover:text-sky-700 bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/60 dark:hover:bg-sky-950 dark:text-sky-300 border border-sky-200 dark:border-sky-800 transition-colors flex items-center gap-1"
                            title="Batafsil ma'lumot va 1 yillik tashriflar tarixi"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Batafsil</span>
                          </button>

                          {isBlack ? (
                            <button
                              type="button"
                              onClick={() => handleRemoveBlacklistDirect(client.id)}
                              className="p-1.5 rounded-xl text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800"
                              title="Qora ro'yxatdan chiqarish"
                            >
                              <ShieldCheck className="w-4 h-4" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedClientForBlacklist(client);
                                setBlacklistReasonInput('');
                              }}
                              className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-slate-200 dark:border-slate-700"
                              title="Qora ro'yxatga kiritish"
                            >
                              <ShieldAlert className="w-4 h-4" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setClientToDelete(client);
                              setDeleteClientError(null);
                            }}
                            className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-slate-200 dark:border-slate-700 transition-colors"
                            title="Mijozni o'chirish"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          </div>
        </div>

        {/* Pagination Controls */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-slate-500 dark:text-slate-400">
            <span>
              Ko'rsatilmoqda:{' '}
              <strong className="font-mono text-slate-800 dark:text-slate-200">
                {rangeStart}–{rangeEnd}
              </strong>{' '}
              /{' '}
              <strong className="font-mono text-slate-800 dark:text-slate-200">
                {effectiveTotalCount}
              </strong>{' '}
              ta mijoz
            </span>

            <label className="inline-flex items-center gap-1.5">
              <span>Sahifada:</span>
              <select
                value={pageSize}
                disabled={isLoadingPage}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-mono font-bold focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer disabled:opacity-50"
              >
                <option value={10}>10</option>
                <option value={15}>15</option>
                <option value={30}>30</option>
                <option value={50}>50</option>
              </select>
            </label>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              disabled={safePage <= 1 || isLoadingPage}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1.5 rounded-xl font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Oldingi</span>
            </button>

            {getPageNumbers().map((item, idx) =>
              item === 'ellipsis' ? (
                <span key={`e-${idx}`} className="px-1.5 text-slate-400 select-none">
                  …
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  disabled={isLoadingPage}
                  onClick={() => setPage(item)}
                  className={`min-w-[32px] h-8 px-2 rounded-xl font-mono font-bold transition-colors ${
                    item === safePage
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {item}
                </button>
              )
            )}

            <button
              type="button"
              disabled={safePage >= effectiveTotalPages || isLoadingPage}
              onClick={() => setPage((p) => Math.min(effectiveTotalPages, p + 1))}
              className="px-2.5 py-1.5 rounded-xl font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 transition-colors"
            >
              <span>Keyingi</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Client Detail Modal */}
      {detailClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-scaleUp">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/60 dark:bg-slate-800/40">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-sky-500 text-white font-black text-xl flex items-center justify-center shadow-md shadow-sky-500/20">
                  {detailClient.name.charAt(0)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                      {detailClient.name}
                    </h2>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                        detailClient.isBlacklisted
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 border-rose-300'
                          : (detailClient.debtAmount || 0) > 0
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300'
                      }`}
                    >
                      {detailClient.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    <span className="font-mono font-bold flex items-center gap-1 text-slate-700 dark:text-slate-300">
                      <Phone className="w-3 h-3 text-sky-500" />
                      {detailClient.phone}
                    </span>
                    <span>•</span>
                    <span>Ro'yxatdan o'tgan: {detailClient.registeredDate || '2025-yildan beri'}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                        (detailClient.cancelledCount || 0) > 0
                          ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <AlertTriangle className="w-3 h-3" />
                      <span>Bekor qilingan bronlar: {detailClient.cancelledCount || 0} marta</span>
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setDetailClient(null)}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body (Scrollable) */}
            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              {/* Blacklist Alert if blacklisted */}
              {detailClient.isBlacklisted && (
                <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200 space-y-2">
                  <div className="flex items-center gap-2 font-black text-xs text-rose-700 dark:text-rose-300 uppercase tracking-wide">
                    <ShieldAlert className="w-4 h-4" />
                    <span>Diqqat: Mijoz Qora Ro'yxatga Kiritilgan!</span>
                  </div>
                  <p className="text-xs leading-relaxed bg-white/70 dark:bg-slate-900/70 p-3 rounded-xl border border-rose-200 dark:border-rose-800/80 font-medium">
                    <strong>Kiritish sababi:</strong> {detailClient.blacklistReason || "Ichki qoidalarni buzgan."}
                  </p>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleRemoveBlacklistDirect(detailClient.id)}
                      className="py-1.5 px-3 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 shadow-sm flex items-center gap-1.5 transition-all"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>Qora ro'yxatdan chiqarish</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Debt Alert / Actions */}
              {(detailClient.debtAmount || 0) > 0 ? (
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-bold">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <span>To'lanmagan qarzdorlik:</span>
                    <span className="font-mono font-black text-sm text-rose-600 dark:text-rose-400">
                      {formatSum(detailClient.debtAmount)} UZS
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openDebtModal(detailClient, 'add')}
                      className="px-2.5 py-1.5 rounded-xl font-bold bg-amber-600 hover:bg-amber-500 text-white transition-colors"
                    >
                      + Qarz qo'shish
                    </button>
                    <button
                      type="button"
                      onClick={() => openDebtModal(detailClient, 'pay')}
                      className="px-2.5 py-1.5 rounded-xl font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                    >
                      Qarzni to'lash
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => openDebtModal(detailClient, 'add')}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 inline-flex items-center gap-1.5 transition-colors"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span>Mijozga qarz yozish</span>
                  </button>
                </div>
              )}

              {/* 4 Metric Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400 font-semibold block">1 Yillik Tashrif</span>
                  <span className="text-base font-black text-sky-600 dark:text-sky-400 font-mono mt-0.5 block">
                    {detailClient.visitsCount} marta
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400 font-semibold block">Jami Xarid</span>
                  <span className="text-base font-black text-slate-800 dark:text-slate-100 font-mono mt-0.5 block">
                    {formatSum(detailClient.totalSpent)} UZS
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/80">
                  <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold block">9-tashrif Bonusi</span>
                  {detailClient.visitsCount % 9 === 8 ? (
                    <span className="text-sm font-black text-amber-600 dark:text-amber-300 mt-0.5 flex items-center gap-1">
                      🎁 BONUS TASHRIF!
                    </span>
                  ) : (
                    <span className="text-sm font-black text-slate-800 dark:text-slate-100 font-mono mt-0.5 block">
                      {detailClient.visitsCount % 9}/8 (yana {8 - (detailClient.visitsCount % 9)} ta)
                    </span>
                  )}
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400 font-semibold block">Qarz Holati</span>
                  <span
                    className={`text-base font-black font-mono mt-0.5 block ${
                      (detailClient.debtAmount || 0) > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {(detailClient.debtAmount || 0) > 0 ? `${formatSum(detailClient.debtAmount)} UZS` : 'Qarzi yo\'q'}
                  </span>
                </div>
              </div>

              {/* 8+1 Loyalty Stamp Card */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-50/80 via-white to-sky-50/50 dark:from-slate-800/90 dark:to-slate-800/50 border border-amber-200/80 dark:border-slate-700 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="text-base">🎫</span>
                    <span className="text-xs font-black text-slate-800 dark:text-slate-200">
                      8+1 Loyallik dasturi: Har 8 ta tashrifdan so'ng 9-tashrif BONUS (bepul)
                    </span>
                  </div>
                  <span className="text-[11px] font-mono font-extrabold text-amber-600 dark:text-amber-400">
                    {detailClient.visitsCount % 9}/8 bajarildi
                  </span>
                </div>

                <div className="grid grid-cols-9 gap-1.5 pt-1">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((num) => {
                    const isCompleted = (detailClient.visitsCount % 9) >= num;
                    return (
                      <div
                        key={num}
                        className={`h-11 rounded-xl flex flex-col items-center justify-center text-[10px] font-bold border transition-all ${
                          isCompleted
                            ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-dashed border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        <span className="text-[11px] font-mono">{num}</span>
                        <span className="text-[9px] font-bold">{isCompleted ? '✓' : '—'}</span>
                      </div>
                    );
                  })}
                  <div
                    className={`h-11 rounded-xl flex flex-col items-center justify-center text-[10px] font-black border transition-all ${
                      detailClient.visitsCount % 9 === 8
                        ? 'bg-gradient-to-br from-amber-500 to-yellow-400 text-slate-900 border-amber-400 shadow-md animate-pulse'
                        : 'bg-amber-100/70 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border-amber-300 dark:border-amber-800/80'
                    }`}
                  >
                    <span className="text-xs">🎁</span>
                    <span className="text-[8px] font-black uppercase tracking-tight">9-Bonus</span>
                  </div>
                </div>
              </div>

              {/* Client Notes if any */}
              {detailClient.notes && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs">
                  <span className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    ℹ️ Mijoz haqida administrator eslatmasi:
                  </span>
                  <p className="text-slate-600 dark:text-slate-400">{detailClient.notes}</p>
                </div>
              )}


              {/* 1 Year Visits History Table (includes cancelled bookings) */}
              {(() => {
                const combinedHistory = [
                  ...(detailClient.visitsHistory || []).map((v) => ({
                    kind: 'visit' as const,
                    id: `v-${v.id}`,
                    date: v.date,
                    time: v.time,
                    roomName: v.roomName,
                    guestsCount: v.guestsCount,
                    durationHours: v.durationHours,
                    totalAmount: v.totalAmount,
                    paymentStatus: v.paymentStatus,
                    notes: v.notes,
                  })),
                  ...(detailClient.cancelledDates || []).map((c) => ({
                    kind: 'cancelled' as const,
                    id: `c-${c.id}`,
                    date: c.date,
                    time: c.time || '',
                    roomName: c.roomName || 'Sauna',
                    guestsCount: 0,
                    durationHours: 0,
                    totalAmount: 0,
                    paymentStatus: 'cancelled' as const,
                    notes: c.bookingDate ? `Bron: ${formatDateDDMMYYYY(c.bookingDate)}${c.bookingTime ? ` ${formatTime24(c.bookingTime)}` : ''}` : 'Bron bekor qilingan',
                  })),
                ].sort((a, b) => {
                  const ak = `${a.date || ''} ${a.time || ''}`;
                  const bk = `${b.date || ''} ${b.time || ''}`;
                  return bk.localeCompare(ak);
                });

                return (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="font-black text-xs sm:text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Calendar className="w-4 h-4 text-sky-500" />
                        <span>1 Yillik Tashriflar Tarixi ({combinedHistory.length} ta yozuv)</span>
                      </h3>
                      <span className="text-[11px] text-slate-400">Oxirgi tashrif: {detailClient.lastVisitDate}</span>
                    </div>

                    <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px]">
                              <th className="py-2.5 px-3">Sana & Vaqt</th>
                              <th className="py-2.5 px-3">Sauna</th>
                              <th className="py-2.5 px-3 text-center">Mehmon</th>
                              <th className="py-2.5 px-3">Davomiyligi</th>
                              <th className="py-2.5 px-3">Summa</th>
                              <th className="py-2.5 px-3">Holat</th>
                              <th className="py-2.5 px-3">Izoh</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                            {combinedHistory.length === 0 ? (
                              <tr>
                                <td colSpan={7} className="py-6 text-center text-slate-400">
                                  Tashriflar tarixi topilmadi.
                                </td>
                              </tr>
                            ) : (
                              combinedHistory.map((item) => (
                                <tr
                                  key={item.id}
                                  className={
                                    item.kind === 'cancelled'
                                      ? 'bg-rose-50/30 dark:bg-rose-950/15 hover:bg-rose-50/60 dark:hover:bg-rose-950/25'
                                      : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/40'
                                  }
                                >
                                  <td className="py-2.5 px-3 font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                                    <div>{item.date}</div>
                                    {item.time && (
                                      <div className="text-[10px] text-slate-400 font-normal">{formatTime24(item.time)}</div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 whitespace-nowrap">{item.roomName}</td>
                                  <td className="py-2.5 px-3 text-center font-bold text-sky-600">
                                    {item.kind === 'cancelled' ? '—' : `${item.guestsCount} kishi`}
                                  </td>
                                  <td className="py-2.5 px-3 whitespace-nowrap">
                                    {item.kind === 'cancelled' ? '—' : `${item.durationHours} soat`}
                                  </td>
                                  <td className="py-2.5 px-3 font-mono font-bold whitespace-nowrap">
                                    {item.kind === 'cancelled' ? '—' : `${formatSum(item.totalAmount)} UZS`}
                                  </td>
                                  <td className="py-2.5 px-3 whitespace-nowrap">
                                    {item.kind === 'cancelled' ? (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                                        Bekor qilingan
                                      </span>
                                    ) : (
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                          item.paymentStatus === 'full'
                                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                            : item.paymentStatus === 'deposit'
                                            ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                                            : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                                        }`}
                                      >
                                        {item.paymentStatus === 'full'
                                          ? "To'langan"
                                          : item.paymentStatus === 'deposit'
                                          ? 'Zalog'
                                          : 'Qarz'}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-slate-500 max-w-[150px] truncate" title={item.notes || ''}>
                                    {item.notes || '-'}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 flex items-center justify-between gap-3">
              <div>
                {!detailClient.isBlacklisted ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedClientForBlacklist(detailClient);
                      setBlacklistReasonInput('');
                    }}
                    className="py-2 px-3 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 border border-rose-300 dark:border-rose-800 flex items-center gap-1.5 transition-colors"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Qora ro'yxatga kiritish</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleRemoveBlacklistDirect(detailClient.id)}
                    className="py-2 px-3 rounded-xl text-xs font-bold text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 flex items-center gap-1.5 transition-colors"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Qora ro'yxatdan chiqarish</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setDetailClient(null)}
                className="py-2 px-5 rounded-xl text-xs font-bold bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm transition-all"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add To Blacklist Reason Modal */}
      {selectedClientForBlacklist && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
                <ShieldAlert className="w-5 h-5" />
                <h2 className="font-extrabold text-base">Qora Ro'yxatga Kiritish</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClientForBlacklist(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300">
              Mijoz: <span className="font-bold text-slate-900 dark:text-white">{selectedClientForBlacklist.name}</span> ({selectedClientForBlacklist.phone})
            </p>

            <div>
              <label className="block text-xs font-semibold mb-1">
                Qora ro'yxatga kiritish sababini batafsil yozing:
              </label>
              <textarea
                value={blacklistReasonInput}
                onChange={(e) => setBlacklistReasonInput(e.target.value)}
                placeholder="Masalan: Sauna anjomlariga zarar yetkazgan, to'lov qilishdan bosh tortgan yoki xodimlar bilan janjal qilgan..."
                rows={3}
                required
                className="w-full text-xs p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedClientForBlacklist(null)}
                className="flex-1 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={!blacklistReasonInput.trim()}
                onClick={handleConfirmBlacklist}
                className="flex-1 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-50 shadow-md transition-all"
              >
                Tasdiqlash va Saqlash
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Debt Add / Pay Modal */}
      {debtModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
          <form
            onSubmit={handleConfirmDebt}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md p-5 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                {debtModal.action === 'add' ? (
                  <PlusCircle className="w-5 h-5 text-amber-500" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                )}
                <h2 className="font-extrabold text-base text-slate-900 dark:text-white">
                  {debtModal.action === 'add' ? 'Mijozga Qarz Yozish' : "Qarzni To'lash (So'ndirish)"}
                </h2>
              </div>
              <button
                type="button"
                disabled={isDebtSubmitting}
                onClick={() => setDebtModal(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <div>
                <div className="font-bold text-slate-900 dark:text-white">{debtModal.client.name}</div>
                <div className="text-[11px] font-mono text-slate-500">{debtModal.client.phone}</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] text-slate-400">Hozirgi qarz:</div>
                <div className="font-mono font-black text-rose-600 dark:text-rose-400">
                  {formatSum(debtModal.client.debtAmount || 0)} UZS
                </div>
              </div>
            </div>

            {debtError && (
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 font-semibold">
                {debtError}
              </div>
            )}

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                {debtModal.action === 'add' ? 'Qarz summasi (UZS)' : "To'lanayotgan summa (UZS)"} *
              </label>
              <div className="relative">
                <FormattedNumberInput
                  allowEmpty
                  value={debtAmountInput || ''}
                  onValueChange={(num) => setDebtAmountInput(num)}
                  placeholder="100 000"
                  required
                  className="w-full px-3 py-2.5 pr-12 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono font-bold text-slate-400">
                  UZS
                </span>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Izoh (ixtiyoriy)
              </label>
              <input
                type="text"
                value={debtNoteInput}
                onChange={(e) => setDebtNoteInput(e.target.value)}
                placeholder={
                  debtModal.action === 'add'
                    ? "Masalan: Bar yoki eski qarz..."
                    : "Masalan: Naqd pul orqali to'ladi"
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={isDebtSubmitting}
                onClick={() => setDebtModal(null)}
                className="flex-1 py-2.5 rounded-xl font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 disabled:opacity-50"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={isDebtSubmitting || debtAmountInput <= 0}
                className={`flex-1 py-2.5 rounded-xl font-bold text-white shadow-md transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                  debtModal.action === 'add'
                    ? 'bg-amber-600 hover:bg-amber-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {isDebtSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{debtModal.action === 'add' ? "Qarzga qo'shish" : "To'lovni tasdiqlash"}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Client Confirmation Modal */}
      {clientToDelete && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => !isDeletingClient && setClientToDelete(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-sm overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-xl bg-rose-500/10 text-rose-500">
                  <Trash2 className="w-5 h-5" />
                </span>
                <h2 className="font-bold text-base text-slate-900 dark:text-white">
                  Mijozni o'chirish
                </h2>
              </div>
              <button
                type="button"
                disabled={isDeletingClient}
                onClick={() => setClientToDelete(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                <strong className="text-slate-900 dark:text-white">{clientToDelete.name}</strong> (
                <span className="font-mono">{clientToDelete.phone}</span>) ni CRM bazasidan
                o'chirishni xohlaysizmi?
              </p>

              {(clientToDelete.debtAmount || 0) > 0 && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                  <span>
                    Diqqat! Mijozda {formatSum(clientToDelete.debtAmount)} UZS qarz mavjud.
                  </span>
                </div>
              )}

              <p className="text-xs text-slate-400">
                Eski tashriflar va kassa tarixi saqlanib qoladi, faqat CRM ro'yxatidan o'chiriladi.
              </p>

              {deleteClientError && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 font-semibold">
                  {deleteClientError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isDeletingClient}
                  onClick={() => setClientToDelete(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors disabled:opacity-50"
                >
                  Bekor qilish
                </button>
                <button
                  type="button"
                  disabled={isDeletingClient}
                  onClick={handleConfirmDeleteClient}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-sm transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  {isDeletingClient ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>{isDeletingClient ? "O'chirilmoqda..." : "O'chirish"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
