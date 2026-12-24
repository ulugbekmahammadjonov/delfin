import React, { useState } from 'react';
import { BellRing, Phone, Clock, Users, DoorClosed, X, Check, CheckCircle2 } from 'lucide-react';
import { useApp } from '@/app/providers/AppContext';
import { useClock } from '@/app/providers/ClockContext';
import { formatBookingDateRelative, formatTime24 } from '@/shared/utils/dateUtils';

export default function BookingReminderModal() {
  const { activeBookingReminder, dismissBookingReminder } = useApp();
  const currentTime = useClock();
  const [copied, setCopied] = useState(false);

  if (!activeBookingReminder) return null;

  const session = activeBookingReminder;
  const startMs = session.startTime ? new Date(session.startTime).getTime() : NaN;
  const minsLeft = !isNaN(startMs)
    ? Math.max(0, Math.ceil((startMs - currentTime) / 60000))
    : 30;

  const formattedDate = formatBookingDateRelative(session.bookingDate, session.startTime);
  const formattedTime = formatTime24(session.bookingTime || session.startTime);

  const handleCopyPhone = () => {
    if (!session.phone) return;
    navigator.clipboard?.writeText(session.phone).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 border-2 border-amber-400 dark:border-amber-500 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-4 flex items-center justify-between text-white">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-white/20 animate-bounce">
              <BellRing className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-black text-base leading-tight">
                Bron vaqti yaqinlashmoqda!
              </h3>
              <p className="text-xs text-amber-50 font-semibold">
                {minsLeft > 0
                  ? `Kelishiga ${minsLeft} daqiqa qoldi`
                  : "Kelish vaqti bo'ldi"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dismissBookingReminder(false)}
            className="p-1 rounded-lg hover:bg-white/20 transition-colors"
            title="5 daqiqadan keyin qayta eslatish"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs">
          <p className="text-slate-700 dark:text-slate-200 font-semibold leading-relaxed">
            Iltimos,{' '}
            <strong className="text-slate-900 dark:text-white">{session.clientName}</strong>{' '}
            (<span className="font-mono font-bold text-sky-600 dark:text-sky-400">{session.phone}</span>) ga
            telefon qilib, bron vaqtini eslating!
          </p>

          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Mijoz:</span>
              <span className="font-extrabold text-sm text-slate-900 dark:text-white">
                {session.clientName}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Phone className="w-3.5 h-3.5 text-amber-600" />
                Telefon:
              </span>
              <button
                type="button"
                onClick={handleCopyPhone}
                title="Raqamni nusxalash"
                className="font-mono font-black text-sm text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-1.5"
              >
                <span>{session.phone}</span>
                {copied && <Check className="w-3.5 h-3.5 text-emerald-500" />}
              </button>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <DoorClosed className="w-3.5 h-3.5 text-amber-600" />
                Sauna:
              </span>
              <span className="font-bold text-slate-800 dark:text-slate-200">
                {session.roomName}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                Kelish vaqti:
              </span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                {formattedDate} {formattedTime}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-amber-600" />
                Mehmonlar:
              </span>
              <span className="font-bold text-slate-800 dark:text-slate-200">
                {session.guestsCount} kishi ({session.durationHours} soat)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => dismissBookingReminder(false)}
              className="flex-1 py-2.5 px-3.5 rounded-xl font-bold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-colors"
            >
              5 daq keyin
            </button>
            <button
              type="button"
              onClick={() => dismissBookingReminder(true)}
              className="flex-1 py-2.5 px-4 rounded-xl font-black text-white bg-emerald-600 hover:bg-emerald-500 shadow-md shadow-emerald-600/20 flex items-center justify-center gap-1.5 transition-all"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Ogohlantirdim</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
