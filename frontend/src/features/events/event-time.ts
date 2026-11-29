// HTML datetime-local contains wall time without an offset. Match it against the
// event zone on both sides of a DST transition. A skipped wall time has no match.
export function eventInstant(value: string, zone: string) {
  const wall = Date.parse(value + 'Z');
  const formatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  function wallTime(ms: number) {
    return formatter.format(new Date(ms)).replace(' ', 'T');
  }
  if (!Number.isFinite(wall)) return null;
  for (const offset of [-1, 1]) {
    const probe = wall + offset * 86400000;
    const candidate = wall - (Date.parse(wallTime(probe) + 'Z') - probe);
    if (wallTime(candidate) === value) return new Date(candidate);
  }
  return null;
}
