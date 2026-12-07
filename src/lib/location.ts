/**
 * Install location: the country (and timezone city) a user installed the app in.
 *
 * Read from the device timezone `record_install` stores on her FIRST install
 * (`app_installs.timezone`), falling back to her profile's timezone. No GPS and
 * no IP: the app asks for neither. The timezone is the device's own setting, so
 * it is the country her phone was in, and its city is the zone's reference city
 * ("Asia/Kolkata" → Kolkata covers all of India), not where she lives.
 *
 * The locale is not used: `en-US` on a phone in India is common (seen in the data).
 *
 * Pure, so it is tested without a database. queries.ts filters by country with
 * `timezonesForCountry`, since the mapping lives here and not in SQL.
 */
import { TIMEZONE_COUNTRY } from './timezone-countries.ts';

/** The users-list country filter: an ISO 3166 code, `all`, or `none` (no timezone known). */
export type CountryFilter = 'all' | 'none' | string;

const COUNTRY_CODE = /^[A-Z]{2}$/;

/** A valid filter value from a query-string value: `all`, `none` or a known country code. */
export function parseCountryFilter(value: string | undefined): CountryFilter {
  if (!value) return 'all';
  if (value === 'all' || value === 'none') return value;
  const code = value.toUpperCase();
  return COUNTRY_CODE.test(code) && timezonesForCountry(code).length > 0 ? code : 'all';
}

/** ISO 3166 code for an IANA timezone, or null when unknown ("UTC", "Etc/GMT+5", null). */
export function countryFromTimezone(timezone: string | null | undefined): string | null {
  if (!timezone) return null;
  return TIMEZONE_COUNTRY[timezone] ?? null;
}

/** Every country code some timezone maps to. */
export const COUNTRY_CODES: readonly string[] = [
  ...new Set(Object.values(TIMEZONE_COUNTRY)),
].sort();

/** Every timezone of a country, for `timezone = any($n)`. Empty for an unknown code. */
export function timezonesForCountry(code: string): string[] {
  return Object.keys(TIMEZONE_COUNTRY).filter((tz) => TIMEZONE_COUNTRY[tz] === code);
}

let displayNames: Intl.DisplayNames | null | undefined;

/** "India" for "IN"; the code itself if the runtime has no name for it. */
export function countryName(code: string): string {
  if (displayNames === undefined) {
    try {
      displayNames = new Intl.DisplayNames(['en'], { type: 'region' });
    } catch {
      displayNames = null;
    }
  }
  return displayNames?.of(code) ?? code;
}

/** "Los Angeles" for "America/Los_Angeles", "Indianapolis" for "America/Indiana/Indianapolis". */
export function timezoneCity(timezone: string | null | undefined): string | null {
  if (!timezone || !timezone.includes('/')) return null;
  const last = timezone.split('/').pop() ?? '';
  return last.replaceAll('_', ' ') || null;
}

/** Regional-indicator emoji flag for an ISO code ("IN" → 🇮🇳). */
export function countryFlag(code: string): string {
  if (!COUNTRY_CODE.test(code)) return '';
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export interface InstallLocation {
  /** ISO 3166 code, or null when the timezone doesn't name a country. */
  country: string | null;
  countryName: string | null;
  /** The timezone's reference city, e.g. "Kolkata". */
  city: string | null;
  timezone: string | null;
}

export function installLocation(timezone: string | null | undefined): InstallLocation {
  const country = countryFromTimezone(timezone);
  return {
    country,
    countryName: country ? countryName(country) : null,
    city: timezoneCity(timezone),
    timezone: timezone ?? null,
  };
}

/** One line for a table cell: "🇮🇳 India · Kolkata", "Asia/Dubai"-style fallbacks, or null. */
export function installLocationLabel(timezone: string | null | undefined): string | null {
  const loc = installLocation(timezone);
  if (!loc.country) return loc.timezone;
  const name = `${countryFlag(loc.country)} ${loc.countryName}`.trim();
  return loc.city ? `${name} · ${loc.city}` : name;
}
