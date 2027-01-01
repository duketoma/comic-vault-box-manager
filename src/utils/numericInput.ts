import type React from 'react';

/**
 * Strips redundant leading zeros from a numeric input string while preserving
 * empty strings (so users can clear a field without it snapping to "0"),
 * standalone "0", and decimal prefixes like "0.5".
 */
export function sanitizeNumericInput(raw: string): string {
  if (raw === '') return '';
  return raw.replace(/^(-?)0+(?=\d)/, '$1');
}

/**
 * Reads an <input type="number"> change event and strips redundant leading zeros
 * both in the returned string and directly on the DOM element (bypassing React's
 * numeric-equality skip for <input type="number"> where "02" == "2").
 */
export function readSanitizedNumericInput(e: React.ChangeEvent<HTMLInputElement>): string {
  const raw = e.target.value;
  const cleaned = sanitizeNumericInput(raw);
  if (cleaned !== raw) {
    e.target.value = cleaned;
  }
  return cleaned;
}
