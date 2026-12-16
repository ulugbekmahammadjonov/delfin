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
} from 'lucide-react';
import { useApp } from '@/app/providers/AppContext';
import { FormattedNumberInput } from '@/shared/ui/FormattedNumberInput';
import { formatSum, formatTime24 } from '@/shared/utils/dateUtils';

interface SessionDetailModalProps {
  sessionId: string | null;
  onClose: () => void;
}

export default function SessionDetailModal({ sessionId, onClose }: SessionDetailModalProps) {
  const {
    sessions,
    clients,
    addSessionCharge,
    paySessionDebt,
    finishSession,
  } = useApp();

  const session = sessionId ? sessions.find((s) => s.id === sessionId) || null : null;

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
    setChargeError(null);
  }, [sessionId, currentDebt]);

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
              <h2 className="font-extrabold text-base text-slate-900 dark:text-white truncate">
                {session.clientName}
              </h2>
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

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 text-xs max-h-[80vh] overflow-y-auto">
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

                {session.status !== 'completed' && (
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
        </div>
      </div>
    </div>
  );
}
