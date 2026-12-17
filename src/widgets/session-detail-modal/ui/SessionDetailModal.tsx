import React, { useState, useEffect } from 'react';
import {
  X,
  ShoppingBag,
  Clock,
  DollarSign,
  PlusCircle,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  User,
  Phone,
  DoorClosed,
  Pencil,
  Save,
  Calendar,
} from 'lucide-react';
import { useApp } from '@/app/providers/AppContext';
import { PaymentStatus, PaymentMethod } from '@/shared/types';
import { FormattedNumberInput } from '@/shared/ui/FormattedNumberInput';
import {
  formatSum,
  formatTime24,
  formatDateDDMMYYYY,
  getCurrentDateString,
} from '@/shared/utils/dateUtils';

interface SessionDetailModalProps {
  sessionId: string | null;
  initialEdit?: boolean;
  onClose: () => void;
}

export default function SessionDetailModal({
  sessionId,
  initialEdit = false,
  onClose,
}: SessionDetailModalProps) {
  const {
    sessions,
    rooms,
    clients,
    addSessionCharge,
    paySessionDebt,
    finishSession,
    updateSession,
  } = useApp();

  const session = sessionId ? sessions.find((s) => s.id === sessionId) || null : null;

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRoomId, setEditRoomId] = useState('');
  const [editGuests, setEditGuests] = useState('1');
  const [editStartDate, setEditStartDate] = useState(getCurrentDateString());
  const [editStartTime, setEditStartTime] = useState('');
  const [editDuration, setEditDuration] = useState<number>(1.5);
  const [editTotalAmount, setEditTotalAmount] = useState<number>(0);
  const [editPaymentStatus, setEditPaymentStatus] = useState<PaymentStatus>('full');
  const [editDepositAmount, setEditDepositAmount] = useState<number>(0);
  const [editPaymentMethod, setEditPaymentMethod] = useState<PaymentMethod>('cash');
  const [editNotes, setEditNotes] = useState('');
  const [isEditSaving, setIsEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [chargeTitle, setChargeTitle] = useState('');
  const [chargeAmount, setChargeAmount] = useState<number>(0);
  const [isAddingCharge, setIsAddingCharge] = useState(false);
  const [chargeError, setChargeError] = useState<string | null>(null);

  const paidAmount = session
    ? session.paymentStatus === 'full'
      ? session.totalAmount
      : session.depositAmount || 0
    : 0;
  const baseUnpaid = session
    ? session.baseUnpaid !== undefined
      ? session.baseUnpaid
      : session.paymentStatus === 'full'
      ? 0
      : Math.max(0, session.totalAmount - paidAmount)
    : 0;
  const extraDebt = session ? session.extraDebt || 0 : 0;
  const currentDebt = session
    ? session.currentDebt !== undefined
      ? session.currentDebt
      : baseUnpaid + extraDebt
    : 0;

  const [payInput, setPayInput] = useState<number>(Math.round(currentDebt));
  const [isPaying, setIsPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  useEffect(() => {
    setPayInput(Math.round(currentDebt));
    setPayError(null);
  }, [sessionId, currentDebt]);

  useEffect(() => {
    setChargeError(null);
    setEditError(null);
    if (
      session &&
      initialEdit &&
      session.status !== 'completed' &&
      session.status !== 'cancelled'
    ) {
      setEditName(session.clientName || '');
      setEditPhone(session.phone || '');
      setEditRoomId(session.roomId || (rooms[0]?.id ?? ''));
      setEditGuests(String(session.guestsCount || 1));
      setEditStartDate(getDateStrFromIso(session.startTime));
      setEditStartTime(
        session.startTime
          ? formatTime24(session.startTime)
          : session.bookingTime || formatTime24(new Date())
      );
      setEditDuration(session.durationHours || 1.5);
      setEditTotalAmount(Math.round(session.totalAmount || 0));
      setEditPaymentStatus(session.paymentStatus || 'full');
      setEditDepositAmount(Math.round(session.depositAmount || 0));
      setEditPaymentMethod(session.paymentMethod || 'cash');
      setEditNotes(session.notes || '');
      setIsEditing(true);
    } else {
      setIsEditing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, initialEdit]);

  const getDateStrFromIso = (iso?: string | null): string => {
    if (!iso) return getCurrentDateString();
    const d = new Date(iso);
    if (isNaN(d.getTime())) return getCurrentDateString();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const startEditMode = () => {
    if (!session) return;
    setEditName(session.clientName || '');
    setEditPhone(session.phone || '');
    setEditRoomId(session.roomId || (rooms[0]?.id ?? ''));
    setEditGuests(String(session.guestsCount || 1));
    setEditStartDate(getDateStrFromIso(session.startTime));
    setEditStartTime(
      session.startTime
        ? formatTime24(session.startTime)
        : session.bookingTime || formatTime24(new Date())
    );
    setEditDuration(session.durationHours || 1.5);
    setEditTotalAmount(Math.round(session.totalAmount || 0));
    setEditPaymentStatus(session.paymentStatus || 'full');
    setEditDepositAmount(Math.round(session.depositAmount || 0));
    setEditPaymentMethod(session.paymentMethod || 'cash');
    setEditNotes(session.notes || '');
    setEditError(null);
    setIsEditing(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    if (!editName.trim()) {
      setEditError("Iltimos, mijoz ismini kiriting!");
      return;
    }
    const timeMatch = editStartTime.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!timeMatch) {
      setEditError("Iltimos, vaqtni 24-soatlik formatda kiriting (masalan: 13:30)!");
      return;
    }
    const hh = Number(timeMatch[1]);
    const mm = Number(timeMatch[2]);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
      setEditError("Vaqt noto'g'ri kiritilgan (soat 00–23, daqiqa 00–59)!");
      return;
    }
    const normalizedTime = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    const [y, m, d] = (editStartDate || getCurrentDateString()).split('-').map(Number);
    const startDateObj = new Date(y, m - 1, d, hh, mm, 0, 0);
    const durationNum = Number(editDuration) || 1.5;
    const endDateObj = new Date(startDateObj.getTime() + durationNum * 3600000);

    const selectedRoom = rooms.find((r) => r.id === editRoomId);
    setIsEditSaving(true);
    setEditError(null);
    try {
      await updateSession(session.id, {
        clientName: editName.trim(),
        phone: editPhone.trim(),
        roomId: editRoomId,
        roomName: selectedRoom ? selectedRoom.name : session.roomName,
        guestsCount: Math.max(1, parseInt(editGuests, 10) || 1),
        durationHours: durationNum,
        startTime: startDateObj.toISOString(),
        endTime: endDateObj.toISOString(),
        ...(session.status === 'booking'
          ? { bookingDate: editStartDate, bookingTime: normalizedTime }
          : {}),
        totalAmount: Number(editTotalAmount) || 0,
        paymentStatus: editPaymentStatus,
        depositAmount:
          editPaymentStatus === 'full'
            ? Number(editTotalAmount) || 0
            : editPaymentStatus === 'deposit'
            ? Number(editDepositAmount) || 0
            : 0,
        paymentMethod: editPaymentMethod,
        notes: editNotes.trim(),
      });
      setIsEditing(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Ma'lumotlarni saqlashda xatolik");
    } finally {
      setIsEditSaving(false);
    }
  };

  if (!session) return null;

  const cleanDigits = (p?: string) => (p || '').replace(/\D/g, '');
  const matchedClient =
    (session.clientId && clients.find((c) => c.id === session.clientId)) ||
    clients.find(
      (c) => cleanDigits(c.phone) && cleanDigits(c.phone) === cleanDigits(session.phone)
    );
  const clientTotalDebt = matchedClient?.debtAmount || 0;

  const charges = session.extraCharges || [];

  const handleAddCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chargeTitle.trim() || chargeAmount <= 0) {
      setChargeError("Xarid izohi va summasini to'g'ri kiriting");
      return;
    }
    setIsAddingCharge(true);
    setChargeError(null);
    try {
      await addSessionCharge(session.id, chargeTitle.trim(), chargeAmount);
      setChargeTitle('');
      setChargeAmount(0);
    } catch (err) {
      setChargeError(err instanceof Error ? err.message : "Xaridni qo'shishda xatolik");
    } finally {
      setIsAddingCharge(false);
    }
  };

  const handlePayOnly = async () => {
    if (payInput <= 0) {
      setPayError("To'lov summasi 0 dan katta bo'lishi kerak");
      return;
    }
    setIsPaying(true);
    setPayError(null);
    try {
      await paySessionDebt(session.id, payInput);
    } catch (err) {
      setPayError(err instanceof Error ? err.message : "To'lovni saqlashda xatolik");
    } finally {
      setIsPaying(false);
    }
  };

  const handleFinishWithPayment = async (leaveAllDebt: boolean) => {
    setIsPaying(true);
    setPayError(null);
    try {
      if (leaveAllDebt) {
        await finishSession(session.id, true, 0);
      } else {
        await finishSession(session.id, false, payInput);
      }
      onClose();
    } catch (err) {
      setPayError(err instanceof Error ? err.message : "Seansni yakunlashda xatolik");
    } finally {
      setIsPaying(false);
    }
  };

  const remainingAfterPay = Math.max(0, currentDebt - (Number(payInput) || 0));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-in fade-in duration-150 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl my-4">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/50">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-2xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <User className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="font-extrabold text-base text-slate-900 dark:text-white truncate">
                  {session.clientName}
                </h2>
                {session.status === 'cancelled' && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30 shrink-0">
                    Bekor qilingan
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                <span className="inline-flex items-center gap-1 font-mono">
                  <Phone className="w-3 h-3" /> {session.phone}
                </span>
                <span className="inline-flex items-center gap-1">
                  <DoorClosed className="w-3 h-3" /> {session.roomName} ({session.guestsCount} kishi)
                </span>
                {session.startTime && (
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Clock className="w-3 h-3" /> {formatTime24(session.startTime)}
                    {session.endTime ? ` — ${formatTime24(session.endTime)}` : ''}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {session.status !== 'completed' && session.status !== 'cancelled' && !isEditing && (
              <button
                type="button"
                onClick={startEditMode}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white shadow-xs inline-flex items-center gap-1.5 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Tahrirlash</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-5 text-xs max-h-[80vh] overflow-y-auto">
          {isEditing ? (
            <form onSubmit={handleSaveEdit} className="space-y-4">
              {editError && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 font-semibold">
                  {editError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Mijoz ismi *
                  </label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Telefon raqami
                  </label>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Sauna
                  </label>
                  <select
                    value={editRoomId}
                    onChange={(e) => setEditRoomId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Mehmonlar soni
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={editGuests}
                    onChange={(e) => setEditGuests(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {session.status === 'booking' ? 'Kelish sanasi' : 'Kirish sanasi'}
                  </label>
                  <div className="relative">
                    <div className="w-full px-3 py-2 pr-8 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold flex items-center justify-between">
                      <span>{formatDateDDMMYYYY(editStartDate)}</span>
                      <Calendar className="w-4 h-4 text-slate-400" />
                    </div>
                    <input
                      type="date"
                      value={editStartDate}
                      onChange={(e) => setEditStartDate(e.target.value || getCurrentDateString())}
                      onClick={(e) => {
                        try {
                          (e.currentTarget as HTMLInputElement).showPicker?.();
                        } catch {}
                      }}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </div>
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {session.status === 'booking' ? 'Kelish vaqti (24s)' : 'Kirish vaqti (24s)'}
                  </label>
                  <input
                    type="text"
                    maxLength={5}
                    placeholder="13:30"
                    value={editStartTime}
                    onChange={(e) => setEditStartTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Davomiylik (soat)
                  </label>
                  <select
                    value={String(editDuration)}
                    onChange={(e) => setEditDuration(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    <option value="1">1 soat</option>
                    <option value="1.5">1.5 soat</option>
                    <option value="2">2 soat</option>
                    <option value="2.5">2.5 soat</option>
                    <option value="3">3 soat</option>
                    <option value="4">4 soat</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Asosiy to'lov summasi (UZS)
                  </label>
                  <FormattedNumberInput
                    value={editTotalAmount}
                    onValueChange={(num) => setEditTotalAmount(num)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    To'lov holati
                  </label>
                  <select
                    value={editPaymentStatus}
                    onChange={(e) => setEditPaymentStatus(e.target.value as PaymentStatus)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    <option value="full">To'liq to'landi</option>
                    <option value="deposit">Oldindan to'lov (Zalog)</option>
                    <option value="postpaid">Chiqishda to'lanadi</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    To'lov usuli
                  </label>
                  <select
                    value={editPaymentMethod}
                    onChange={(e) => setEditPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    <option value="cash">Naqd pul</option>
                    <option value="card">Plastik karta</option>
                    <option value="qr">Click / Payme</option>
                    <option value="mixed">Aralash to'lov</option>
                  </select>
                </div>
              </div>

              {editPaymentStatus === 'deposit' && (
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Olingan avans / zalog (UZS)
                  </label>
                  <FormattedNumberInput
                    value={editDepositAmount}
                    onValueChange={(num) => setEditDepositAmount(num)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold text-sky-600 dark:text-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              )}

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  Izoh
                </label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={isEditSaving}
                  onClick={() => setIsEditing(false)}
                  className="px-4 py-2 rounded-xl font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={isEditSaving}
                  className="px-5 py-2 rounded-xl font-bold text-white bg-sky-600 hover:bg-sky-500 shadow-sm inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {isEditSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>{isEditSaving ? 'Saqlanmoqda...' : "O'zgarishlarni saqlash"}</span>
                </button>
              </div>
            </form>
          ) : (
            <>
          {/* Summary KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <span className="text-[10px] text-slate-400 block">Asosiy to'lov</span>
              <span className="font-mono font-black text-sm text-slate-900 dark:text-white mt-0.5 block">
                {formatSum(session.totalAmount)} UZS
              </span>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                To'langan: {formatSum(paidAmount)}
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <span className="text-[10px] text-slate-400 block">Qo'shimcha xarid/vaqt</span>
              <span className="font-mono font-black text-sm text-amber-600 dark:text-amber-400 mt-0.5 block">
                +{formatSum(extraDebt)} UZS
              </span>
              <span className="text-[10px] text-slate-400">{charges.length} ta yozuv</span>
            </div>

            <div className="p-3 rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/70">
              <span className="text-[10px] text-rose-500 font-bold block">Joriy seans qarzi</span>
              <span className="font-mono font-black text-sm text-rose-600 dark:text-rose-400 mt-0.5 block">
                {formatSum(currentDebt)} UZS
              </span>
              <span className="text-[10px] text-slate-500">
                {baseUnpaid > 0 ? `Zalogdan qoldiq: ${formatSum(baseUnpaid)}` : "Qo'shimcha hisob"}
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <span className="text-[10px] text-slate-400 block">Mijoz umumiy qarzi</span>
              <span
                className={`font-mono font-black text-sm mt-0.5 block ${
                  clientTotalDebt > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {formatSum(clientTotalDebt)} UZS
              </span>
              <span className="text-[10px] text-slate-400">CRM balansi</span>
            </div>
          </div>

          {/* Add Purchase / Charge Form */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <ShoppingBag className="w-4 h-4 text-sky-500" />
              <span>Qo'shimcha xarid / buyurtma qo'shish (Joriy qarzga yoziladi)</span>
            </div>

            {chargeError && (
              <div className="p-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 font-semibold">
                {chargeError}
              </div>
            )}

            <form onSubmit={handleAddCharge} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-6">
                <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-1">
                  Nima xarid qildi? (Izoh) *
                </label>
                <input
                  type="text"
                  value={chargeTitle}
                  onChange={(e) => setChargeTitle(e.target.value)}
                  placeholder="Masalan: 2 ta choy, 1 ta eman venigi, suv..."
                  required
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-1">
                  Summa (UZS) *
                </label>
                <FormattedNumberInput
                  allowEmpty
                  value={chargeAmount || ''}
                  onValueChange={(num) => setChargeAmount(num)}
                  placeholder="50 000"
                  required
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="sm:col-span-3">
                <button
                  type="submit"
                  disabled={isAddingCharge}
                  className="w-full py-2 px-3 rounded-xl font-bold text-white bg-sky-600 hover:bg-sky-500 shadow-sm flex items-center justify-center gap-1.5 disabled:opacity-60 transition-all"
                >
                  {isAddingCharge ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <PlusCircle className="w-4 h-4" />
                  )}
                  <span>Qo'shish</span>
                </button>
              </div>
            </form>

            {/* List of charges & extra time */}
            {charges.length > 0 && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-700/70 space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Seans davomidagi xaridlar va qo'shimcha vaqtlar:
                </div>
                <div className="divide-y divide-slate-200/70 dark:divide-slate-700/60 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 px-3">
                  {charges.map((ch) => (
                    <div key={ch.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                            ch.chargeType === 'extra_time'
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                          }`}
                        >
                          {ch.chargeType === 'extra_time' ? 'Vaqt' : 'Xarid'}
                        </span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {ch.title}
                        </span>
                        {ch.createdAt && (
                          <span className="text-[10px] font-mono text-slate-400">
                            ({formatTime24(ch.createdAt)})
                          </span>
                        )}
                      </div>
                      <span className="font-mono font-extrabold text-amber-600 dark:text-amber-400 whitespace-nowrap">
                        +{formatSum(ch.amount)} UZS
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Payment / Settlement Section */}
          {currentDebt > 0 ? (
            <div className="p-4 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60 space-y-3">
              <div className="flex items-center justify-between">
                <div className="font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                  <DollarSign className="w-4 h-4 text-emerald-600" />
                  <span>Joriy qarz uchun to'lov qilish (To'liq yoki Qisman)</span>
                </div>
                <span className="font-mono font-black text-rose-600 dark:text-rose-400">
                  Jami qarz: {formatSum(currentDebt)} UZS
                </span>
              </div>

              {payError && (
                <div className="p-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 font-semibold">
                  {payError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                    Mijoz to'layotgan summa (UZS)
                  </label>
                  <div className="relative">
                    <FormattedNumberInput
                      allowEmpty
                      value={payInput || ''}
                      onValueChange={(num) => setPayInput(num)}
                      placeholder={formatSum(currentDebt)}
                      className="w-full px-3 py-2 pr-12 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 font-mono font-black text-sm text-emerald-700 dark:text-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono font-bold text-slate-400">
                      UZS
                    </span>
                  </div>
                </div>

                <div className="text-[11px] text-slate-600 dark:text-slate-300 bg-white/70 dark:bg-slate-900/60 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                  {remainingAfterPay <= 0 ? (
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      To'liq to'lanadi — joriy qarz va vaqtinchalik qarz o'chiriladi.
                    </span>
                  ) : (
                    <span className="text-amber-700 dark:text-amber-300 font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      Qisman to'lov: qolgan <strong>{formatSum(remainingAfterPay)} UZS</strong> mijozning umumiy qarzida qoladi.
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={isPaying || payInput <= 0}
                  onClick={handlePayOnly}
                  className="px-4 py-2.5 rounded-xl font-bold text-white bg-emerald-600 hover:bg-emerald-500 shadow-sm flex items-center gap-1.5 disabled:opacity-50 transition-all"
                >
                  {isPaying && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>To'lovni saqlash</span>
                </button>

                {session.status !== 'completed' && session.status !== 'cancelled' && (
                  <>
                    <button
                      type="button"
                      disabled={isPaying}
                      onClick={() => handleFinishWithPayment(false)}
                      className="px-4 py-2.5 rounded-xl font-bold text-white bg-sky-600 hover:bg-sky-500 shadow-sm flex items-center gap-1.5 disabled:opacity-50 transition-all"
                    >
                      {isPaying && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>
                        {payInput > 0
                          ? "To'lov bilan yakunlash"
                          : 'Qarzga yozib yakunlash'}
                      </span>
                    </button>

                    {payInput > 0 && (
                      <button
                        type="button"
                        disabled={isPaying}
                        onClick={() => handleFinishWithPayment(true)}
                        className="px-3.5 py-2.5 rounded-xl font-bold text-amber-700 dark:text-amber-300 bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/60 dark:hover:bg-amber-900/60 border border-amber-300 dark:border-amber-700 disabled:opacity-50 transition-all"
                      >
                        To'lovsiz (Qarzga) yakunlash
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>Ushbu seans bo'yicha to'lanmagan qarz yo'q.</span>
            </div>
          )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
