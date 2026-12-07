import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  adInteractionLabel,
  INSTALL_APPS,
  installApp,
  installAppSql,
  installChannel,
  installChannelSql,
  installSourceLabel,
  metaAppLabel,
  noInstallSourceReason,
  utmLabel,
} from './install-source.ts';

describe('installChannel', () => {
  it('is null without an attribution row', () => {
    assert.equal(installChannel(null, null), null);
    assert.equal(installChannel(undefined, 'organic'), null);
  });

  it('keeps meta and organic as they are', () => {
    assert.equal(installChannel('meta', null), 'meta');
    assert.equal(installChannel('organic', null), 'organic');
  });

  it('splits google_play on utm_medium: a store visit is organic, anything else a referral', () => {
    assert.equal(installChannel('google_play', 'organic'), 'play_store');
    assert.equal(installChannel('google_play', 'Organic'), 'play_store');
    // Play's own "can't tell", seen on real installs: not a tagged link.
    assert.equal(installChannel('google_play', '(not set)'), 'play_store');
    assert.equal(installChannel('google_play', 'cpc'), 'referral');
    assert.equal(installChannel('google_play', null), 'referral');
  });
});

describe('installChannelSql', () => {
  it('covers every channel, on the alias it is given', () => {
    const sql = installChannelSql('ua');
    for (const value of [
      "'meta'",
      "'play_store'",
      "'referral'",
      "'organic'",
      "'(not set)'",
      'ua.source',
    ]) {
      assert.ok(sql.includes(value), value);
    }
  });
});

describe('installSourceLabel', () => {
  it('names a channel whatever the platform', () => {
    assert.equal(installSourceLabel('meta', 'android'), 'Meta ad');
    assert.equal(installSourceLabel('play_store', null), 'Play Store (organic)');
  });

  it('says why there is no channel', () => {
    assert.equal(installSourceLabel(null, 'ios'), 'App Store · not tracked');
    assert.equal(installSourceLabel(null, 'android'), 'Not recorded');
    assert.equal(installSourceLabel('nonsense', null), 'Not recorded');
    assert.match(noInstallSourceReason('ios'), /aggregate/);
    assert.match(noInstallSourceReason('android'), /Share usage data/);
  });
});

describe('installApp', () => {
  it('reads the Meta app that answered', () => {
    assert.equal(
      installApp({ source: 'meta', meta_source_app: 'com.instagram.android' }),
      'instagram',
    );
    assert.equal(
      installApp({ source: 'meta', meta_source_app: 'com.facebook.katana' }),
      'facebook',
    );
    assert.equal(installApp({ source: 'meta', meta_source_app: 'com.facebook.lite' }), 'facebook');
    assert.equal(installApp({ source: 'meta', meta_source_app: 'com.facebook.orca' }), 'messenger');
    assert.equal(installApp({ source: 'meta', meta_source_app: null }), 'meta_other');
  });

  it('reads a referral link’s utm_source', () => {
    const link = (utm_source: string) =>
      installApp({ source: 'google_play', utm: { utm_source, utm_medium: 'paid' } });
    assert.equal(link('tiktok'), 'tiktok');
    assert.equal(link('TikTok_Ads'), 'tiktok');
    assert.equal(link('ig'), 'instagram');
    assert.equal(link('facebook.com'), 'facebook');
    assert.equal(link('youtube'), 'youtube');
    assert.equal(link('google'), 'google');
    assert.equal(link('newsletter'), 'other_link');
  });

  it('keeps Play Store and direct installs apart, and null without a row', () => {
    assert.equal(
      installApp({
        source: 'google_play',
        utm: { utm_source: 'google-play', utm_medium: 'organic' },
      }),
      'play_store',
    );
    assert.equal(
      installApp({
        source: 'google_play',
        utm: { utm_source: '(not set)', utm_medium: '(not set)' },
      }),
      'play_store',
    );
    assert.equal(installApp({ source: 'organic' }), 'direct');
    assert.equal(installApp({ source: null }), null);
  });

  it('has SQL for every app', () => {
    const sql = installAppSql('ua');
    for (const app of INSTALL_APPS) assert.ok(sql.includes(`'${app}'`), app);
  });
});

describe('adInteractionLabel', () => {
  it('reads Meta’s click-through flag', () => {
    assert.equal(adInteractionLabel(true), 'Clicked the ad');
    assert.equal(adInteractionLabel(false), 'Saw the ad (view-through)');
    assert.equal(adInteractionLabel(null), null);
  });
});

describe('metaAppLabel', () => {
  it('names the Meta apps and passes anything else through', () => {
    assert.equal(metaAppLabel('com.instagram.android'), 'Instagram');
    assert.equal(metaAppLabel('com.facebook.katana'), 'Facebook');
    assert.equal(metaAppLabel('com.example.app'), 'com.example.app');
    assert.equal(metaAppLabel(null), null);
  });
});

describe('utmLabel', () => {
  it('joins source and medium when present', () => {
    assert.equal(utmLabel({ utm_source: 'google', utm_medium: 'cpc' }), 'google / cpc');
    assert.equal(utmLabel({ utm_source: 'newsletter' }), 'newsletter');
    assert.equal(utmLabel({}), null);
    assert.equal(utmLabel(null), null);
  });
});
