import React, { useRef } from 'react';
import { Calendar } from 'lucide-react';

interface DateInputDMYProps {
  value: string; // YYYY-MM-DD or ''
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
}

export function formatIsoToDDMMYY(iso?: string | null): string {
  if (!iso) return '';
  const match = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '';
  const [, yyyy, mm, dd] = match;
  return `${dd}/${mm}/${yyyy.slice(-2)}`;
}

export const DateInputDMY: React.FC<DateInputDMYProps> = ({
  value,
  onChange,
  className = '',
  placeholder = 'dd/mm/yy',
  disabled = false,
  required = false,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const display = formatIsoToDDMMYY(value);

  const openPicker = () => {
    if (disabled || !inputRef.current) return;
    const el = inputRef.current as HTMLInputElement & { showPicker?: () => void };
    if (typeof el.showPicker === 'function') {
      try {
        el.showPicker();
        return;
      } catch {
        // Fallback to native overlay click
      }
    }
    el.focus();
    el.click();
  };

  return (
    <div
      onClick={openPicker}
      className={`relative flex items-center justify-between gap-2 cursor-pointer select-none ${
        disabled ? 'opacity-50 cursor-not-allowed' : ''
      } ${className}`}
    >
      <span
        className={`font-mono ${
          display ? 'text-slate-900 dark:text-white' : 'text-slate-400 font-normal'
        }`}
      >
        {display || placeholder}
      </span>
      <Calendar className="w-4 h-4 text-slate-400 flex-shrink-0 pointer-events-none" />
      <input
        ref={inputRef}
        type="date"
        value={value}
        disabled={disabled}
        required={required}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => {
          e.stopPropagation();
          try {
            (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
          } catch {
            // ignore
          }
        }}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
        aria-label={placeholder}
      />
    </div>
  );
};
