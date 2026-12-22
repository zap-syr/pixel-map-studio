import type { NumberRules } from '../../lib/numberInput';

/**
 * Attributes of a numeric field. It is a text input on purpose: `type="number"` follows the locale of the browser
 * and silently drops a decimal comma ("2,5" becomes 25). The role keeps it a number for assistive technology;
 * the arrow keys are handled by the field.
 */
export function numberInputProps(value: number, { min, max, integer }: NumberRules) {
  return {
    type: 'text',
    role: 'spinbutton',
    inputMode: integer ? 'numeric' : 'decimal',
    autoComplete: 'off',
    spellCheck: false,
    'aria-valuenow': value,
    'aria-valuemin': min ?? undefined,
    'aria-valuemax': max ?? undefined,
  } as const;
}
