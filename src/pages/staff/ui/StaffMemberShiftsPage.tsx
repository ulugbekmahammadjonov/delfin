import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useApp } from '@/app/providers/AppContext';
import { StaffShiftRecord } from '@/shared/types';
import {
  formatDateDDMMYYYY,
  formatSum,
  getCurrentDateString,
  getCurrentMonthString,
} from '@/shared/utils/dateUtils';
import AddShiftModal from './AddShiftModal';
import EditShiftModal from './EditShiftModal';
import {
  ArrowLeft,
  Calendar,
  Clock,
  Coffee,
  DollarSign,
  Pencil,
  Plus,
  Trash2,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';

export default function StaffMemberShiftsPage() {
  const { memberId } = useParams<{ memberId: string }>();
  const navigate = useNavigate();
  const { userRole, staffMembers, staffShifts, deleteStaffShift } = useApp();

  const member = useMemo(
    () => staffMembers.find((m) => m.id === memberId) || null,
    [staffMembers, memberId]
  );

  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthString());

  const [isAddShiftOpen, setIsAddShiftOpen] = useState<boolean>(false);
  const [isEditShiftOpen, setIsEditShiftOpen] = useState<boolean>(false);
  const [shiftToEdit, setShiftToEdit] = useState<StaffShiftRecord | null>(null);
  const [shiftToDelete, setShiftToDelete] = useState<StaffShiftRecord | null>(null);

  const memberShifts = useMemo(() => {
    if (!memberId) return [];
    return staffShifts
      .filter((s) => {
        if (s.employeeId !== memberId) return false;
        if (selectedMonth && !s.date.startsWith(selectedMonth)) return false;
        return true;
      })
      .sort((a, b) => {
        const cmp = b.date.localeCompare(a.date);
        if (cmp !== 0) return cmp;
        return (b.checkInTime || '').localeCompare(a.checkInTime || '');
      });
  }, [staffShifts, memberId, selectedMonth]);

  const totals = useMemo(() => {
    const raw = memberShifts.reduce(
      (acc, s) => {
        acc.breakHours += Number(s.breakHours) || 0;
        acc.workHours += Number(s.totalWorkHours) || 0;
        acc.earned += Number(s.earnedAmount) || 0;
        acc.advance += Number(s.cashAdvance) || 0;
        acc.balance += Number(s.balance) || 0;
        acc.shiftDebtSum += Number(s.debtAmount ?? Math.max(0, (Number(s.cashAdvance) || 0) - (Number(s.earnedAmount) || 0))) || 0;
        return acc;
      },
      { breakHours: 0, workHours: 0, earned: 0, advance: 0, balance: 0, shiftDebtSum: 0 }
    );
    return {
      ...raw,
      payable: Math.max(0, raw.balance),
      debt: Math.max(0, raw.advance - raw.earned),
    };
  }, [memberShifts]);

  if (!member) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => navigate('/staff')}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Xodimlarga qaytish</span>
        </button>

        <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-2">
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            Xodim topilmadi yoki ma'lumotlar yuklanmoqda...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/staff')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 shadow-sm transition-colors"
            title="Orqaga (Xodimlar va Ish haqi)"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Orqaga</span>
          </button>

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <UserCheck className="w-5 h-5 text-sky-500" />
              <h1 className="text-xl md:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                {member.name} — Smenalar Tabeli
              </h1>
              {userRole === 'super_admin' && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                  {formatSum(member.hourlyRate)} so'm/soat
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className={`grid grid-cols-2 ${userRole === 'super_admin' ? 'lg:grid-cols-5' : 'lg:grid-cols-3'} gap-3`}>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Ishlagan kun & soati
            </span>
            <Clock className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white">
            {memberShifts.length} kun{' '}
            <span className="text-sm font-bold text-sky-600 dark:text-sky-400">
              ({Math.round(totals.workHours * 10) / 10} soat)
            </span>
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">Sof ishlangan vaqt</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Ishdan tashqari holat
            </span>
            <Coffee className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl font-black text-amber-600 dark:text-amber-400">
            {Math.round(totals.breakHours * 10) / 10} soat
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">Jami tanaffus / chiqishlar</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Olingan pul (Avans)
            </span>
            <Wallet className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl font-black text-amber-600 dark:text-amber-400 font-mono">
            {formatSum(totals.advance)} <span className="text-xs font-sans">so'm</span>
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">
            {userRole === 'super_admin'
              ? `Jami haq: ${formatSum(totals.earned)} so'm`
              : 'Kassadan olingan pullar'}
          </span>
        </div>

        {userRole === 'super_admin' && (
          <>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Qo'lga tegishi kerak
                </span>
                <DollarSign className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                {formatSum(totals.payable)} <span className="text-xs font-sans">so'm</span>
              </div>
              <span className="text-[11px] text-slate-400 mt-1 block">Avans ayirilgan qoldiq</span>
            </div>

            <div
              className={`p-4 rounded-2xl border shadow-sm ${
                totals.debt > 0
                  ? 'bg-rose-500/10 border-rose-500/30'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Qarz
                </span>
                <Wallet className={`w-4 h-4 ${totals.debt > 0 ? 'text-rose-500' : 'text-slate-400'}`} />
              </div>
              <div
                className={`text-xl font-black font-mono ${
                  totals.debt > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {formatSum(totals.debt)} <span className="text-xs font-sans">so'm</span>
              </div>
              <span className="text-[11px] text-slate-400 mt-1 block">
                {totals.debt > 0 ? 'Avans ish haqqidan oshgan' : "Qarz yo'q"}
              </span>
            </div>
          </>
        )}
      </div>

      {/* Filters Bar */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Oy:</span>
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
          Jami: <strong className="text-sky-600 dark:text-sky-400">{memberShifts.length}</strong> ta smena
        </span>
      </div>

      {/* Dedicated Employee Shifts Tabel */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-800/40">
          <h2 className="font-bold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-sky-500" />
            <span>Kunbay Smena va Davomat Tabeli</span>
          </h2>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-400 font-medium">
              {selectedMonth ? `Oy: ${selectedMonth}` : 'Barcha davr'}
            </span>
            <button
              type="button"
              onClick={() => setIsAddShiftOpen(true)}
              className="px-3.5 py-2 text-xs font-bold text-white bg-sky-500 hover:bg-sky-600 active:scale-95 rounded-xl shadow-lg shadow-sky-500/20 transition-all flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Smena Kiritish</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px] tracking-wider">
              <tr>
                <th className="py-3 px-4">Sana</th>
                <th className="py-3 px-4">Kelgan vaqti</th>
                <th className="py-3 px-4">Ketgan vaqti</th>
                <th className="py-3 px-4">Ishdan tashqari holat</th>
                <th className="py-3 px-4 text-right">Sof ish soati</th>
                <th className="py-3 px-4 text-right">Olingan pul (Avans)</th>
                <th className="py-3 px-4 text-center">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {memberShifts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400 text-xs">
                    Tanlangan davr uchun smena yozuvlari topilmadi.
                  </td>
                </tr>
              ) : (
                memberShifts.map((shift) => (
                  <tr
                    key={shift.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-4 whitespace-nowrap font-mono font-bold text-slate-900 dark:text-white">
                      {formatDateDDMMYYYY(shift.date)}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono text-xs font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                        {shift.checkInTime}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {shift.checkOutTime ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono text-xs font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                          {shift.checkOutTime}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          Ishda
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      {shift.breakHours > 0 ? (
                        <div className="inline-flex flex-col gap-0.5">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold text-xs w-max border border-amber-500/20">
                            <Coffee className="w-3.5 h-3.5" />
                            <span>{shift.breakHours} soat</span>
                          </span>
                          {shift.breakReason && (
                            <span
                              className="text-[11px] text-slate-500 dark:text-slate-400 max-w-[220px] truncate"
                              title={shift.breakReason}
                            >
                              {shift.breakReason}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400 text-xs">Yo'q (To'liq ishladi)</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {shift.checkOutTime ? (
                        <>
                          <span className="text-sm font-black text-sky-600 dark:text-sky-400 font-mono">
                            {shift.totalWorkHours}
                          </span>{' '}
                          <span className="text-xs text-slate-400">soat</span>
                        </>
                      ) : (
                        <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          Jarayonda
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {shift.cashAdvance > 0 ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg font-mono font-extrabold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20">
                          {formatSum(shift.cashAdvance)} so'm
                        </span>
                      ) : (
                        <span className="text-slate-400 font-mono">0 so'm</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setShiftToEdit(shift);
                            setIsEditShiftOpen(true);
                          }}
                          className="p-1.5 text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                          title="Tahrirlash"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setShiftToDelete(shift)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                          title="O'chirish"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>

            {memberShifts.length > 0 && (
              <tfoot className="bg-slate-50 dark:bg-slate-800/80 font-bold border-t-2 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white">
                <tr>
                  <td colSpan={3} className="py-3 px-4 text-right uppercase text-[11px]">
                    Jami ({memberShifts.length} ta smena):
                  </td>
                  <td className="py-3 px-4 font-mono text-amber-600 dark:text-amber-400">
                    {Math.round(totals.breakHours * 10) / 10} soat
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-sky-600 dark:text-sky-400">
                    {Math.round(totals.workHours * 10) / 10} soat
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-amber-600 dark:text-amber-400">
                    {formatSum(totals.advance)} so'm
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {userRole === 'super_admin' && (
                      <span
                        className={`font-mono ${
                          totals.debt > 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        Qarz: {formatSum(totals.debt)} so'm
                      </span>
                    )}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Add / Edit Shift Modals */}
      <AddShiftModal
        isOpen={isAddShiftOpen}
        onClose={() => setIsAddShiftOpen(false)}
        preselectedDate={getCurrentDateString()}
        preselectedEmployeeId={member.id}
      />

      <EditShiftModal
        isOpen={isEditShiftOpen}
        shift={shiftToEdit}
        onClose={() => {
          setIsEditShiftOpen(false);
          setShiftToEdit(null);
        }}
      />

      {/* Delete Shift Confirmation Modal */}
      {shiftToDelete && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => setShiftToDelete(null)}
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
                  Smenani o'chirish
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShiftToDelete(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                <strong className="font-mono text-slate-900 dark:text-white">
                  {formatDateDDMMYYYY(shiftToDelete.date)}
                </strong>{' '}
                ({shiftToDelete.checkInTime} – {shiftToDelete.checkOutTime || 'Hali ishda'}) kungi smena
                yozuvini o'chirishni xohlaysizmi?
              </p>
              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShiftToDelete(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors"
                >
                  Bekor qilish
                </button>
                <button
                  type="button"
                  onClick={() => {
                    deleteStaffShift(shiftToDelete.id);
                    setShiftToDelete(null);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-sm transition-colors inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>O'chirish</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
