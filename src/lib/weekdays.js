// Single source of truth for weekday labels.
// Convention: 0 = Sunday … 6 = Saturday  (matches JS getDay() and
// PostgreSQL's extract(dow …)).
// Used by HoursTab, SalonPage hours grid, and SlotPicker.

export const WEEKDAYS = [
  { wd: 0, label: 'Sunday' },
  { wd: 1, label: 'Monday' },
  { wd: 2, label: 'Tuesday' },
  { wd: 3, label: 'Wednesday' },
  { wd: 4, label: 'Thursday' },
  { wd: 5, label: 'Friday' },
  { wd: 6, label: 'Saturday' },
];

// Array of just the labels indexed by weekday number (0–6).
export const WEEKDAY_LABELS = WEEKDAYS.map(w => w.label);
