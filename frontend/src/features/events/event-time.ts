const supportedZones = new Map<string, string | null>();

// Older timezone databases know Kyiv under its previous IANA identifier.
export function resolveEventZone(zone: string): string | null {
  const cached = supportedZones.get(zone);
  if (cached !== undefined) return cached;
  const candidates =
    zone === 'Europe/Kyiv' || zone === 'Europe/Kiev' ? ['Europe/Kyiv', 'Europe/Kiev'] : [zone];
  for (const candidate of candidates) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: candidate });
      supportedZones.set(zone, candidate);
      return candidate;
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }
  supportedZones.set(zone, null);
  return null;
}

// HTML datetime-local contains wall time without an offset. Match it against the
// event zone on both sides of a DST transition. A skipped wall time has no match.
export function eventInstant(value: string, zone: string) {
  const wall = Date.parse(value + 'Z');
  const timeZone = resolveEventZone(zone);
  if (!Number.isFinite(wall) || !timeZone) return null;
  const formatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone,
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
  for (const offset of [-1, 1]) {
    const probe = wall + offset * 86400000;
    const candidate = wall - (Date.parse(wallTime(probe) + 'Z') - probe);
    if (wallTime(candidate) === value) return new Date(candidate);
  }
  return null;
}
