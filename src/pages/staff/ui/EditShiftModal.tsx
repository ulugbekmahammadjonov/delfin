import React, { useState, useEffect } from 'react';
import { useApp } from '@/app/providers/AppContext';
import { StaffShiftRecord } from '@/shared/types';
import { calculateShiftHours, calculateShiftBreakdown, formatSum } from '@/shared/utils/dateUtils';
import { FormattedNumberInput } from '@/shared/ui/FormattedNumberInput';
import { TimeInput24 } from '@/shared/ui/TimeInput24';
import { DateInputDMY } from '@/shared/ui/DateInputDMY';
import {
  X,
  Clock,
  Calendar,
  User,
  Coffee,
  DollarSign,
  Wallet,
  FileText,
  AlertCircle,
  Save,
  Moon,
} from 'lucide-react';

interface EditShiftModalProps {
  shift: StaffShiftRecord | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function EditShiftModal({ shift, isOpen, onClose }: EditShiftModalProps) {
  const { staffMembers, updateStaffShift, userRole, staffBonusConfig } = useApp();

  const [date, setDate] = useState<string>('');
  const [checkInTime, setCheckInTime] = useState<string>('06:00');
  const [checkOutTime, setCheckOutTime] = useState<string>('19:00');
  const [breakStartTime, setBreakStartTime] = useState<string>('');
  const [breakEndTime, setBreakEndTime] = useState<string>('');
  const [breakReason, setBreakReason] = useState<string>('');
  const [fallbackBreakHours, setFallbackBreakHours] = useState<number>(0);
  const [hourlyRate, setHourlyRate] = useState<number>(20000);
  const [cashAdvance, setCashAdvance] = useState<string>('0');
  const [notes, setNotes] = useState<string>('');
  const [error, setError] = useState<string>('');

  useEffect(() => {
    if (shift) {
      setDate(shift.date);
      setCheckInTime(shift.checkInTime || '');
      setCheckOutTime(shift.checkOutTime || '');
      const rawReason = shift.breakReason || '';
      const rangeMatch = rawReason.match(/^\[(\d{2}:\d{2})[–-](\d{2}:\d{2})\]\s*(.*)$/);
      if (rangeMatch) {
        setBreakStartTime(rangeMatch[1]);
        setBreakEndTime(rangeMatch[2]);
        setBreakReason(rangeMatch[3] || '');
        setFallbackBreakHours(0);
      } else {
        setBreakStartTime('');
        setBreakEndTime('');
        setBreakReason(rawReason);
        setFallbackBreakHours(Number(shift.breakHours) || 0);
      }
      setHourlyRate(shift.hourlyRate || 20000);
      setCashAdvance(String(shift.cashAdvance || 0));
      setNotes(shift.notes || '');
      setError('');
    }
  }, [shift]);

  if (!isOpen || !shift) return null;

  const parseHhmm = (val: string): number | null => {
    if (!/^\d{2}:\d{2}$/.test(val)) return null;
    const [h, m] = val.split(':').map(Number);
    if (h > 23 || m > 59) return null;
    return h * 60 + m;
  };

  const bStartMin = parseHhmm(breakStartTime);
  const bEndMin = parseHhmm(breakEndTime);
  let breakMinutes = 0;
  let hasBreakRange = false;
  if (bStartMin !== null && bEndMin !== null) {
    hasBreakRange = true;
    let diff = bEndMin - bStartMin;
    if (diff < 0) diff += 24 * 60;
    breakMinutes = diff;
  } else if (fallbackBreakHours > 0) {
    breakMinutes = Math.round(fallbackBreakHours * 60);
  }
  const parsedBreak = Math.round((breakMinutes / 60) * 100) / 100;
  const breakLabel =
    breakMinutes > 0
      ? `${Math.floor(breakMinutes / 60) > 0 ? `${Math.floor(breakMinutes / 60)} soat ` : ''}${
          breakMinutes % 60 > 0 ? `${breakMinutes % 60} daq` : ''
        }`.trim()
      : '0 soat';

  const breakdown = calculateShiftBreakdown(
    checkInTime,
    checkOutTime,
    parsedBreak,
    hourlyRate || 20000,
    staffBonusConfig
  );
  const grossHours = breakdown.grossHours;
  const netHours = breakdown.netHours;
  const earnedAmount = breakdown.totalEarned;
  const advanceAmount = Math.max(0, parseInt(cashAdvance.replace(/\s/g, ''), 10) || 0);
  const payableBalance = Math.max(0, earnedAmount - advanceAmount);
  const shiftDebt = Math.max(0, advanceAmount - earnedAmount);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) {
      setError('Sanani kiriting!');
      return;
    }
    if (!checkInTime) {
      setError('Iltimos, kelish soatini kiriting!');
      return;
    }
    if (checkOutTime && netHours <= 0) {
      setError('Sof ishlangan soat 0 dan katta bo‘lishi kerak!');
      return;
    }

    const formattedBreakReason =
      hasBreakRange && parsedBreak > 0
        ? `[${breakStartTime}–${breakEndTime}]${breakReason.trim() ? ` ${breakReason.trim()}` : ''}`
        : breakReason.trim();

    updateStaffShift(shift.id, {
      date,
      checkInTime,
      checkOutTime,
      breakHours: parsedBreak,
      breakReason: formattedBreakReason,
      hourlyRate,
      cashAdvance: advanceAmount,
      notes: notes.trim(),
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base">
                Smenani Tahrirlash: {shift.employeeName}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ish vaqtlari, shaxsiy ishlar tanaffusi va avans summasini o'zgartirish
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-5 flex-1">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Sana va Xodim */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Xodim
              </label>
              <div className="px-3 py-2 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold text-slate-800 dark:text-slate-200">
                {shift.employeeName}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-sky-500" />
                  Sana
                </span>
              </label>
              <DateInputDMY
                value={date}
                onChange={setDate}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold"
              />
            </div>
          </div>

          {/* Kelish va Ketish soatlari */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60">
            <div>
              <label className="block text-xs font-semibold text-emerald-600 dark:text-emerald-400 mb-1.5">
                🟢 Kelish soati (24h)
              </label>
              <TimeInput24
                value={checkInTime}
                onChange={setCheckInTime}
                placeholder="06:00"
                className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-rose-600 dark:text-rose-400 mb-1.5">
                🔴 Ketish soati (24h) <span className="text-[10px] font-normal text-slate-400">(ixtiyoriy)</span>
              </label>
              <TimeInput24
                value={checkOutTime}
                onChange={setCheckOutTime}
                placeholder="Bo'sh = hali ishda"
                className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
          </div>

          {/* Avans */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              <span className="flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-emerald-500" />
                Olingan pul
              </span>
            </label>
            <FormattedNumberInput
              allowEmpty
              value={cashAdvance}
              onValueChange={(num, fmt) => setCashAdvance(fmt ? String(num) : '')}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Ishdan tashqari holat */}
          <div className="p-4 rounded-xl bg-amber-500/5 dark:bg-amber-500/10 border border-amber-500/20 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-600 dark:text-amber-400">
                <Coffee className="w-4 h-4" />
                <span>Ishdan tashqari holat (Shaxsiy ishlar, tanaffus)</span>
              </div>
              {parsedBreak > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-amber-500/20 text-amber-700 dark:text-amber-300">
                  Yo'q bo'lgan: {breakLabel}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Chiqib ketgan vaqt (24h)
                </label>
                <TimeInput24
                  value={breakStartTime}
                  onChange={setBreakStartTime}
                  placeholder="12:00"
                  className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Qaytib kelgan vaqt (24h)
                </label>
                <TimeInput24
                  value={breakEndTime}
                  onChange={setBreakEndTime}
                  placeholder="13:30"
                  className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Yo'q bo'lgan vaqti
                </label>
                <div className="h-[40px] px-3 bg-white dark:bg-slate-900 border border-amber-300/60 dark:border-amber-700/60 rounded-xl flex items-center justify-between text-sm font-mono font-bold text-amber-600 dark:text-amber-400">
                  <span>{breakLabel}</span>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Sababi / Izohi
              </label>
              <input
                type="text"
                value={breakReason}
                onChange={(e) => setBreakReason(e.target.value)}
                placeholder="Shaxsiy ish bilan chiqib ketdi..."
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* Calculation summary */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-2">
            {checkInTime && !checkOutTime && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Hali ishda (ketish vaqti kiritilmagan)
              </div>
            )}
            {breakdown.bonusHours > 0 && staffBonusConfig.enabled && (
              <div className="p-2 rounded-lg bg-purple-500/10 border border-purple-500/20 text-xs text-purple-700 dark:text-purple-300 flex items-center justify-between">
                <span>
                  🌙 Tungi bonus ({staffBonusConfig.startTime}-{staffBonusConfig.endTime}): {breakdown.bonusHours}h × {formatSum(staffBonusConfig.bonusHourlyRate)}
                </span>
                <span className="font-bold font-mono">
                  +{formatSum(breakdown.bonusEarned)} so'm
                </span>
              </div>
            )}
            <div className="space-y-2.5">
              <div className={`grid grid-cols-2 ${userRole === 'super_admin' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3 text-xs`}>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Sof ish soati:</span>
                  <span className="font-bold text-sky-600 dark:text-sky-400 text-sm">{netHours} soat</span>
                </div>
                {userRole === 'super_admin' && (
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Hisoblangan haq:</span>
                    <span className="font-bold text-indigo-600 dark:text-indigo-400 text-sm">{formatSum(earnedAmount)} so'm</span>
                  </div>
                )}
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Olingan avans:</span>
                  <span className="font-bold text-amber-600 dark:text-amber-400 text-sm">{formatSum(advanceAmount)} so'm</span>
                </div>
              </div>
              {userRole === 'super_admin' && (
                <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-200 dark:border-slate-700">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Qoldiq to'lov:</span>
                    <span className="font-bold text-sm text-emerald-600 dark:text-emerald-400">
                      {formatSum(payableBalance)} so'm
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Qarz:</span>
                    <span
                      className={`font-bold text-sm ${
                        shiftDebt > 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {formatSum(shiftDebt)} so'm
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-xl transition-colors"
          >
            Bekor qilish
          </button>
          <button
            onClick={handleSubmit}
            className="px-5 py-2 text-xs font-bold text-white bg-amber-500 hover:bg-amber-600 active:scale-95 rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" />
            O'zgarishlarni Saqlash
          </button>
        </div>
      </div>
    </div>
  );
}
