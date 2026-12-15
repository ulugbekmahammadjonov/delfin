import React from 'react';
import { formatNumberInput, parseFormattedNumber } from '@/shared/utils/dateUtils';

export interface FormattedNumberInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> {
  value: number | string | null | undefined;
  onValueChange: (numericValue: number, formattedString: string) => void;
  allowEmpty?: boolean;
}

export function FormattedNumberInput({
  value,
  onValueChange,
  allowEmpty = false,
  ...rest
}: FormattedNumberInputProps) {
  const displayValue = value === '' && allowEmpty ? '' : formatNumberInput(value);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, '');
    if (!digits && allowEmpty) {
      onValueChange(0, '');
      return;
    }
    const formatted = formatNumberInput(digits);
    const num = parseFormattedNumber(digits);
    onValueChange(num, formatted);
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode="numeric"
      value={displayValue}
      onChange={handleChange}
    />
  );
}
