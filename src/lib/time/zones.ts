export interface TimeZoneOption {
  /** IANA name, e.g. America/Chicago */
  id: string;
  /** e.g. Chicago, or "Knox, Indiana" where the name has three parts */
  city: string;
  /** Minutes ahead of UTC right now */
  offset: number;
  /** e.g. UTC−6, UTC+5:30 */
  offsetLabel: string;
  /** e.g. Central Time */
  name: string;
  /** The short form shown once chosen, e.g. "Chicago (UTC−6)" */
  label: string;
  /** Everything it can be found by, normalized with `searchable` */
  search: string;
}

// Browsers still list these cities under names they no longer use.
const CURRENT_NAMES: Record<string, string> = {
  Asmera: 'Asmara',
  Calcutta: 'Kolkata',
  Faeroe: 'Faroe',
  Godthab: 'Nuuk',
  Katmandu: 'Kathmandu',
  Kiev: 'Kyiv',
  Rangoon: 'Yangon',
  Saigon: 'Ho Chi Minh City',
  Truk: 'Chuuk'
};

type NameStyle = 'longOffset' | 'longGeneric' | 'short';

function zoneName(timeZone: string, timeZoneName: NameStyle, at: Date): string {
  return (
    new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName })
      .formatToParts(at)
      .find((part) => part.type === 'timeZoneName')?.value ?? ''
  );
}

function offsetMinutes(timeZone: string, at: Date): number {
  const match = zoneName(timeZone, 'longOffset', at).match(/([+-])(\d+):(\d+)/);
  if (!match) return 0; // plain "GMT"
  return (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3]));
}

export function formatOffset(minutes: number): string {
  if (minutes === 0) return 'UTC';
  const abs = Math.abs(minutes);
  const rest = abs % 60 ? `:${String(abs % 60).padStart(2, '0')}` : '';
  return `UTC${minutes < 0 ? '−' : '+'}${Math.floor(abs / 60)}${rest}`;
}

function cityOf(id: string): string {
  const [, region, city] = id.split('/');
  const parts = city ? [city, region] : [region ?? id];
  return parts.map((part) => CURRENT_NAMES[part] ?? part.replaceAll('_', ' ')).join(', ');
}

const labelOf = (city: string, offsetLabel: string) =>
  city === offsetLabel ? city : `${city} (${offsetLabel})`;

export function timeZoneLabel(id: string, at = new Date()): string {
  return labelOf(cityOf(id), formatOffset(offsetMinutes(id, at)));
}

export function searchable(text: string): string {
  return text
    .toLowerCase()
    .replaceAll('−', '-')
    .replace(/[_,()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** All zones from west to east, and by city within the same offset. */
export function listTimeZones(ids: string[], at = new Date()): TimeZoneOption[] {
  return ids
    .map((id) => {
      const offset = offsetMinutes(id, at);
      const offsetLabel = formatOffset(offset);
      const city = cityOf(id);
      const name = zoneName(id, 'longGeneric', at);
      const search = searchable(
        [id, id.replaceAll('/', ' '), city, name, zoneName(id, 'short', at), offsetLabel].join(' ')
      );
      return { id, city, offset, offsetLabel, name, label: labelOf(city, offsetLabel), search };
    })
    .sort((a, b) => a.offset - b.offset || a.city.localeCompare(b.city));
}

export function findTimeZones(zones: TimeZoneOption[], typed: string): TimeZoneOption[] {
  // "+5" must not be read as two words, nor "utc -6" as "utc" and "-6"
  const words = searchable(typed)
    .replace(/\b(utc|gmt) (?=[+-])/g, '$1')
    .replace(/\bgmt(?=[+-])/g, 'utc')
    .split(' ');
  return zones.filter((zone) => words.every((word) => zone.search.includes(word)));
}
