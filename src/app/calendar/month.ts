const pad = (value: number) => String(value).padStart(2, '0');

export function localDay(date: Date): string {
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

export function asDate(day: string): Date {
  return new Date(day + 'T12:00:00');
}

export function shiftMonth(day: string, delta: number): string {
  const date = asDate(day);
  const preferred = date.getDate();
  date.setMonth(date.getMonth() + delta, 1);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  date.setDate(Math.min(preferred, last.getDate()));
  return localDay(date);
}

export function monthGrid(day: string): string[] {
  const cursor = asDate(day);
  cursor.setDate(1);
  const offset = (cursor.getDay() + 6) % 7;
  const last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
  const count = Math.ceil((offset + last.getDate()) / 7) * 7;
  cursor.setDate(1 - offset);
  return Array.from({ length: count }, () => {
    const current = localDay(cursor);
    cursor.setDate(cursor.getDate() + 1);
    return current;
  });
}
