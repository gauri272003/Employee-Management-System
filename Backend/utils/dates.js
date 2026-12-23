/**
 * Date helpers. Days are stored as "YYYY-MM-DD" strings in the company time zone
 * (APP_TIMEZONE, default Asia/Kolkata), so check-ins line up with the office day.
 */
const TZ = process.env.APP_TIMEZONE || 'Asia/Kolkata';

// "YYYY-MM-DD" for a date in the company time zone
const dayKey = (date = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);

// "YYYY-MM" for a date
const monthKey = (date = new Date()) => dayKey(date).slice(0, 7);

// Time like "09:41 AM" in the company time zone
const timeLabel = (date) =>
  date
    ? new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: true }).format(date)
    : '-';

// All day keys in a month "YYYY-MM"
const daysInMonth = (month) => {
  const [y, m] = month.split('-').map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
};

// Weekday 0 (Sun) - 6 (Sat) for a "YYYY-MM-DD" key
const weekday = (key) => new Date(`${key}T00:00:00Z`).getUTCDay();

// Working days (Mon-Fri, not a holiday) between two keys, inclusive
const workingDaysBetween = (fromKey, toKey, holidayKeys = []) => {
  const holidays = new Set(holidayKeys);
  let count = 0;
  const d = new Date(`${fromKey}T00:00:00Z`);
  const end = new Date(`${toKey}T00:00:00Z`);
  while (d <= end) {
    const key = d.toISOString().slice(0, 10);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6 && !holidays.has(key)) count += 1;
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return count;
};

const isValidDayKey = (key) => /^\d{4}-\d{2}-\d{2}$/.test(String(key || '')) && !isNaN(new Date(`${key}T00:00:00Z`));
const isValidMonthKey = (key) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(key || ''));

const monthName = (month) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

module.exports = { TZ, dayKey, monthKey, timeLabel, daysInMonth, weekday, workingDaysBetween, isValidDayKey, isValidMonthKey, monthName };
