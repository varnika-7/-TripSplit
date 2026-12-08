export function localDateTime(value: string | Date): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function tripDay(startDate: string, occurredAt: string): number {
  const day = localDateTime(occurredAt).slice(0, 10);
  return Math.max(1, (Date.parse(day) - Date.parse(startDate)) / 86_400_000 + 1);
}
