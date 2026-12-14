// Pure date helpers. All app dates are local calendar days stored as 'YYYY-MM-DD'.
// Day differences use UTC midnights so daylight-saving changes never shift a count.

const DAY_MS = 86400000;

export function pad(n) { return String(n).padStart(2, '0'); }

export function toKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayKey(now = new Date()) { return toKey(now); }

export function isKey(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function utc(key) {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

// Whole calendar days from a to b (b - a). Same day = 0.
export function diffDays(a, b) { return Math.round((utc(b) - utc(a)) / DAY_MS); }

export function addDays(key, n) {
  const d = new Date(utc(key) + n * DAY_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

// Adds calendar months, clamping to the last day (31 Jan + 1 month = 28/29 Feb).
export function addMonths(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  const total = (m - 1) + n;
  const ny = y + Math.floor(total / 12);
  const nm = ((total % 12) + 12) % 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${ny}-${pad(nm + 1)}-${pad(Math.min(d, last))}`;
}

// 0 = Monday ... 6 = Sunday
export function weekdayMon(key) { return (new Date(utc(key)).getUTCDay() + 6) % 7; }

export function startOfWeek(key) { return addDays(key, -weekdayMon(key)); }

export function range(from, to) {
  const out = [];
  for (let k = from; diffDays(k, to) >= 0; k = addDays(k, 1)) out.push(k);
  return out;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function formatLong(key) {
  const [y, m, d] = key.split('-').map(Number);
  return `${DAYS[weekdayMon(key)]} ${d} ${MONTHS[m - 1]} ${y}`;
}

export function formatShort(key) {
  const [, m, d] = key.split('-').map(Number);
  return `${d} ${MONTHS[m - 1].slice(0, 3)}`;
}

export function formatShortYear(key) {
  const [y, m, d] = key.split('-').map(Number);
  return `${d} ${MONTHS[m - 1].slice(0, 3)} ${y}`;
}

export function dayInitial(key) { return DAYS[weekdayMon(key)][0]; }

// Friendly relative label for task due dates.
export function relativeLabel(key, today) {
  const n = diffDays(today, key);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n < 0) return `${-n} days ago`;
  if (n < 7) return DAYS[weekdayMon(key)];
  return formatShort(key);
}

export function greeting(hour) {
  if (hour < 5) return 'Good night';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}
