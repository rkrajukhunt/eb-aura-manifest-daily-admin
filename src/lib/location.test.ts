import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  COUNTRY_CODES,
  countryFlag,
  countryFromTimezone,
  countryName,
  installLocation,
  installLocationLabel,
  parseCountryFilter,
  timezoneCity,
  timezonesForCountry,
} from './location.ts';

describe('countryFromTimezone', () => {
  it('maps current and old zone names to a country', () => {
    assert.equal(countryFromTimezone('Asia/Kolkata'), 'IN');
    assert.equal(countryFromTimezone('Asia/Calcutta'), 'IN');
    assert.equal(countryFromTimezone('America/Los_Angeles'), 'US');
    assert.equal(countryFromTimezone('America/Indiana/Indianapolis'), 'US');
    assert.equal(countryFromTimezone('Europe/Istanbul'), 'TR');
    assert.equal(countryFromTimezone('Pacific/Auckland'), 'NZ');
  });

  it('is null when the zone names no country', () => {
    assert.equal(countryFromTimezone('UTC'), null);
    assert.equal(countryFromTimezone('Etc/GMT+5'), null);
    assert.equal(countryFromTimezone(null), null);
    assert.equal(countryFromTimezone(''), null);
  });
});

describe('timezonesForCountry', () => {
  it('lists every zone of a country, old names included', () => {
    const india = timezonesForCountry('IN');
    assert.ok(india.includes('Asia/Kolkata'));
    assert.ok(india.includes('Asia/Calcutta'));
    assert.ok(timezonesForCountry('US').length > 20);
    assert.deepEqual(timezonesForCountry('ZZ'), []);
  });

  it('covers every country code', () => {
    assert.ok(COUNTRY_CODES.includes('IN'));
    for (const code of COUNTRY_CODES) assert.ok(timezonesForCountry(code).length > 0);
  });
});

describe('parseCountryFilter', () => {
  it('accepts all, none and known codes, case-insensitively', () => {
    assert.equal(parseCountryFilter(undefined), 'all');
    assert.equal(parseCountryFilter('all'), 'all');
    assert.equal(parseCountryFilter('none'), 'none');
    assert.equal(parseCountryFilter('in'), 'IN');
    assert.equal(parseCountryFilter('US'), 'US');
  });

  it('falls back to all on anything else', () => {
    assert.equal(parseCountryFilter('ZZ'), 'all');
    assert.equal(parseCountryFilter('India'), 'all');
    assert.equal(parseCountryFilter("IN' or 1=1"), 'all');
  });
});

describe('labels', () => {
  it('names countries and flags them', () => {
    assert.equal(countryName('IN'), 'India');
    assert.equal(countryFlag('IN'), '🇮🇳');
    assert.equal(countryFlag('bad'), '');
  });

  it('takes the city from the zone', () => {
    assert.equal(timezoneCity('America/Los_Angeles'), 'Los Angeles');
    assert.equal(timezoneCity('America/Indiana/Indianapolis'), 'Indianapolis');
    assert.equal(timezoneCity('UTC'), null);
    assert.equal(timezoneCity(null), null);
  });

  it('builds the install location', () => {
    assert.deepEqual(installLocation('Asia/Kolkata'), {
      country: 'IN',
      countryName: 'India',
      city: 'Kolkata',
      timezone: 'Asia/Kolkata',
    });
    assert.equal(installLocationLabel('Asia/Kolkata'), '🇮🇳 India · Kolkata');
    assert.equal(installLocationLabel('UTC'), 'UTC');
    assert.equal(installLocationLabel(null), null);
  });
});
