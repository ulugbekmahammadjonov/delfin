import React, { useState } from 'react';
import { Timer, Phone, Clock, Users, DoorClosed, X, Check, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useApp } from '@/app/providers/AppContext';
import { useClock } from '@/app/providers/ClockContext';
import { formatTime24 } from '@/shared/utils/dateUtils';

export default function SessionEndingReminderModal() {
  const { activeSessionEndingReminder, dismissSessionEndingReminder } = useApp();
  const currentTime = useClock();
  const [copied, setCopied] = useState(false);

  if (!activeSessionEndingReminder) return null;

  const session = activeSessionEndingReminder;
  const endMs = session.endTime ? new Date(session.endTime).getTime() : NaN;
  const diffMs = !isNaN(endMs) ? endMs - currentTime : 0;
  const isOvertime = diffMs <= 0;
  const minsLeft = !isNaN(endMs)
    ? isOvertime
      ? Math.max(1, Math.floor(Math.abs(diffMs) / 60000))
      : Math.max(1, Math.ceil(diffMs / 60000))
    : 15;

  const handleCopyPhone = () => {
    if (!session.phone) return;
    navigator.clipboard?.writeText(session.phone).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        className={`bg-white dark:bg-slate-900 border-2 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl ${
          isOvertime
            ? 'border-rose-500 dark:border-rose-500'
            : 'border-amber-400 dark:border-amber-500'
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 py-4 flex items-center justify-between text-white ${
            isOvertime
              ? 'bg-gradient-to-r from-rose-600 to-orange-600'
              : 'bg-gradient-to-r from-amber-500 to-orange-500'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-white/20 animate-bounce">
              {isOvertime ? (
                <AlertTriangle className="w-5 h-5 text-white" />
              ) : (
                <Timer className="w-5 h-5 text-white" />
              )}
            </div>
            <div>
              <h3 className="font-black text-base leading-tight">
                {isOvertime ? 'Seans vaqti tugadi!' : 'Seans vaqti tugamoqda!'}
              </h3>
              <p className="text-xs text-white/90 font-semibold">
                {isOvertime
                  ? `+${minsLeft} daqiqa o'tib ketdi`
                  : `Tugashiga ${minsLeft} daqiqa qoldi`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dismissSessionEndingReminder(false)}
            className="p-1 rounded-lg hover:bg-white/20 transition-colors"
            title="5 daqiqadan keyin qayta eslatish"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs">
          <p className="text-slate-700 dark:text-slate-200 font-semibold leading-relaxed">
            <strong className="text-slate-900 dark:text-white">{session.clientName}</strong>{' '}
            (<span className="font-bold text-sky-600 dark:text-sky-400">{session.roomName}</span>)
            {isOvertime
              ? ' seans vaqti tugab bo‘ldi — mijozni ogohlantiring yoki vaqtni uzaytiring!'
              : ` seans vaqti tugashiga ${minsLeft} daqiqa qoldi — mijozga eslatib qo‘ying!`}
          </p>

          <div
            className={`p-3.5 rounded-2xl border space-y-2.5 ${
              isOvertime
                ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800'
                : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Mijoz:</span>
              <span className="font-extrabold text-sm text-slate-900 dark:text-white">
                {session.clientName}
              </span>
            </div>

            {session.phone && (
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
            )}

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
                Tugash vaqti:
              </span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                {session.startTime ? `${formatTime24(session.startTime)} — ` : ''}
                {formatTime24(session.endTime)}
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
              onClick={() => dismissSessionEndingReminder(false)}
              className="flex-1 py-2.5 px-3.5 rounded-xl font-bold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-colors"
            >
              5 daq keyin
            </button>
            <button
              type="button"
              onClick={() => dismissSessionEndingReminder(true)}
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
