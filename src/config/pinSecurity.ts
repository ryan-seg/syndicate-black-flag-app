const TRIVIAL_SEQUENTIAL_OR_KEYPAD_PINS = new Set([
  // Ascending & descending sequences
  '0123',
  '1234',
  '2345',
  '3456',
  '4567',
  '5678',
  '6789',
  '9876',
  '8765',
  '7654',
  '6543',
  '5432',
  '4321',
  '3210',
  // Keypad columns, rows & diagonals
  '2580',
  '0852',
  '1470',
  '0741',
  '3690',
  '0963',
  '1590',
  '0951',
  '3570',
  '0753',
  '1230',
  '4560',
  '7890',
]);

export function validateHardenedPin(pin: string): { valid: boolean; reason?: string } {
  const clean = String(pin || '').trim();
  if (!/^\d{4}$/.test(clean)) {
    return { valid: false, reason: 'PIN must be exactly 4 digits.' };
  }
  // Reject repeating digits (0000..9999)
  if (/^(\d)\1{3}$/.test(clean)) {
    return {
      valid: false,
      reason: 'Avoid repeating digits (like 0000 or 7777). Pick a less obvious 4-digit PIN.',
    };
  }
  // Reject sequential and keypad line PINs
  if (TRIVIAL_SEQUENTIAL_OR_KEYPAD_PINS.has(clean)) {
    return {
      valid: false,
      reason: 'Avoid easy sequences or keypad lines (like 1234 or 2580). Pick a stronger 4-digit PIN.',
    };
  }
  return { valid: true };
}
