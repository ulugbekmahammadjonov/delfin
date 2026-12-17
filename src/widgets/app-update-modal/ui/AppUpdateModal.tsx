import React, { useEffect, useRef, useState, useCallback } from 'react';
import { RefreshCw, Sparkles, CheckCircle2, Info } from 'lucide-react';
import { formatDateTime24 } from '@/shared/utils/dateUtils';

interface VersionManifest {
  buildId: string;
  builtAt?: string;
  notes?: string[];
}

const DEFAULT_NOTES = [
  "Yangi funksiyalar va tizim yaxshilanishlari ishga tushirildi",
  "Ma'lumotlar bilan ishlash tezligi va barqarorligi oshirildi",
  "Saqlangan seanslar, bronlar va CRM ma'lumotlari o'chib ketmaydi",
];

const CHECK_INTERVAL_MS = 60 * 1000;
const SNOOZE_DURATION_MS = 10 * 60 * 1000;
const FOCUS_DEBOUNCE_MS = 15 * 1000;

export default function AppUpdateModal() {
  const [updateInfo, setUpdateInfo] = useState<VersionManifest | null>(null);
  const [snoozedUntil, setSnoozedUntil] = useState<number>(0);
  const [snoozedBuildId, setSnoozedBuildId] = useState<string | null>(null);
  const [isReloading, setIsReloading] = useState(false);

  const lastCheckAtRef = useRef<number>(0);
  const currentBuildId =
    typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : '';

  const checkForUpdate = useCallback(
    async (force = false) => {
      if (!import.meta.env.PROD || !currentBuildId) return;
      const now = Date.now();
      if (!force && now - lastCheckAtRef.current < FOCUS_DEBOUNCE_MS) return;
      lastCheckAtRef.current = now;

      try {
        const res = await fetch(`/version.json?t=${now}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' },
        });
        if (!res.ok) return;
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) return;

        const data = (await res.json()) as VersionManifest;
        if (data?.buildId && data.buildId !== currentBuildId) {
          setUpdateInfo(data);
        }
      } catch {
        // Ignore transient network failures during background checks
      }
    },
    [currentBuildId]
  );

  useEffect(() => {
    if (!import.meta.env.PROD) return;

    const initialTimer = window.setTimeout(() => {
      checkForUpdate(true);
    }, 5000);

    const intervalId = window.setInterval(() => {
      checkForUpdate(true);
    }, CHECK_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdate(false);
      }
    };
    const handleFocus = () => {
      checkForUpdate(false);
    };
    const handlePreloadError = () => {
      setUpdateInfo((prev) =>
        prev || {
          buildId: 'preload-mismatch',
          builtAt: new Date().toISOString(),
          notes: DEFAULT_NOTES,
        }
      );
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('vite:preloadError', handlePreloadError);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('vite:preloadError', handlePreloadError);
    };
  }, [checkForUpdate]);

  if (!updateInfo) return null;

  const isSnoozed =
    snoozedBuildId === updateInfo.buildId && Date.now() < snoozedUntil;
  if (isSnoozed) return null;

  const notes =
    Array.isArray(updateInfo.notes) && updateInfo.notes.length > 0
      ? updateInfo.notes
      : DEFAULT_NOTES;

  const handleReload = async () => {
    setIsReloading(true);
    try {
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((key) => window.caches.delete(key)));
      }
    } catch {
      // Ignore cache API errors
    }
    window.location.reload();
  };

  const handleLater = () => {
    setSnoozedBuildId(updateInfo.buildId);
    setSnoozedUntil(Date.now() + SNOOZE_DURATION_MS);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 border-2 border-sky-400/70 dark:border-sky-500/60 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="bg-gradient-to-r from-sky-600 via-cyan-600 to-teal-500 px-5 py-4 flex items-center justify-between text-white">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-white/20">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-black text-base leading-tight">
                Yangi yangilanish mavjud!
              </h3>
              <p className="text-xs text-sky-50 font-semibold">
                Delfin Sauna CRM tizimi yangilandi
                {updateInfo.builtAt ? ` • ${formatDateTime24(updateInfo.builtAt)}` : ''}
              </p>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs">
          <p className="text-slate-700 dark:text-slate-200 leading-relaxed font-medium">
            Tizimning yangi versiyasi ishga tushirildi. Yangi imkoniyatlar va tuzatishlar to'liq
            ishlashi uchun ilovani yangilab olishingiz tavsiya etiladi.
          </p>

          <div className="p-3.5 rounded-2xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/70 space-y-2">
            <div className="text-[11px] font-black uppercase tracking-wider text-sky-700 dark:text-sky-300">
              Yangilanish izohlari:
            </div>
            <ul className="space-y-1.5">
              {notes.map((note, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 text-slate-700 dark:text-slate-200 font-medium"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 flex items-start gap-2 text-[11px]">
            <Info className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <span>
              Agar hozir ochiq formaga ma'lumot kiritayotgan bo'lsangiz, avval uni saqlab, so'ng{' '}
              <strong>«Yangilash»</strong> tugmasini bosing.
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={isReloading}
              onClick={handleLater}
              className="px-4 py-2.5 rounded-xl font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
              Keyinroq
            </button>
            <button
              type="button"
              disabled={isReloading}
              onClick={handleReload}
              className="px-5 py-2.5 rounded-xl font-black text-white bg-gradient-to-r from-sky-600 to-cyan-500 hover:from-sky-500 hover:to-cyan-400 shadow-lg shadow-sky-500/25 inline-flex items-center gap-2 transition-all disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isReloading ? 'animate-spin' : ''}`} />
              <span>{isReloading ? 'Yangilanmoqda...' : 'Yangilash'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
