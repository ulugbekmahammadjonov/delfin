import React, { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';

interface TimeInput24Props {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
}

const HOURS_24 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

function formatMaskedTime(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length === 0) return '';

  let h = digits.slice(0, 2);
  if (h.length === 2) {
    const hNum = Number(h);
    if (hNum > 23) h = '23';
  } else if (h.length === 1 && Number(h) > 2) {
    h = `0${h}`;
  }

  if (digits.length <= 2 && !(digits.length === 1 && Number(digits[0]) > 2)) {
    return h;
  }

  const minRaw = digits.length === 1 && Number(digits[0]) > 2 ? '' : digits.slice(2, 4);
  if (!minRaw) return h;

  let m = minRaw;
  if (m.length === 1 && Number(m) > 5) {
    m = '5';
  } else if (m.length === 2 && Number(m) > 59) {
    m = '59';
  }

  return `${h}:${m}`;
}

function finalizeTime(val: string): string {
  const digits = val.replace(/\D/g, '').slice(0, 4);
  if (!digits) return '';
  if (digits.length === 1) {
    return `0${digits}:00`;
  }
  if (digits.length === 2) {
    const h = Math.min(23, Number(digits));
    return `${String(h).padStart(2, '0')}:00`;
  }
  if (digits.length === 3) {
    const h = Math.min(23, Number(digits.slice(0, 2)));
    const m = Math.min(59, Number(digits[2]) * 10);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const h = Math.min(23, Number(digits.slice(0, 2)));
  const m = Math.min(59, Number(digits.slice(2, 4)));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const TimeInput24: React.FC<TimeInput24Props> = ({
  value,
  onChange,
  className = '',
  placeholder = '14:30',
  required,
  disabled,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const normalized = /^\d{2}:\d{2}$/.test(value) ? value : '14:00';
  const [selectedHour, selectedMinute] = normalized.split(':');

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = formatMaskedTime(e.target.value);
    onChange(next);
  };

  const handleBlur = () => {
    if (!value) return;
    const finalized = finalizeTime(value);
    if (finalized !== value) onChange(finalized);
  };

  const pickHour = (h: string) => {
    onChange(`${h}:${selectedMinute}`);
  };

  const pickMinute = (m: string) => {
    onChange(`${selectedHour}:${m}`);
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className="relative flex items-center w-full">
      <input
        type="text"
        inputMode="numeric"
        maxLength={5}
        value={value}
        onChange={handleTextChange}
        onBlur={handleBlur}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        className={`w-full pr-9 ${className}`}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        title="Vaqtni tanlash (24-soatlik)"
        className="absolute right-2 p-1 rounded-md text-slate-400 hover:text-sky-500 dark:hover:text-sky-400 transition-colors disabled:opacity-40"
      >
        <Clock className="w-4 h-4" />
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-1.5 z-50 w-44 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
          <div className="grid grid-cols-2 text-center text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 py-1.5">
            <span>Soat</span>
            <span>Daqiqa</span>
          </div>
          <div className="grid grid-cols-2 h-48 divide-x divide-slate-100 dark:divide-slate-800">
            <div className="overflow-y-auto p-1 space-y-0.5">
              {HOURS_24.map((h) => {
                const active = h === selectedHour;
                return (
                  <button
                    key={h}
                    type="button"
                    onClick={() => pickHour(h)}
                    className={`w-full py-1 rounded-lg text-xs font-mono font-bold transition-colors ${
                      active
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {h}
                  </button>
                );
              })}
            </div>
            <div className="overflow-y-auto p-1 space-y-0.5">
              {MINUTES_60.map((m) => {
                const active = m === selectedMinute;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => pickMinute(m)}
                    className={`w-full py-1 rounded-lg text-xs font-mono font-bold transition-colors ${
                      active
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
