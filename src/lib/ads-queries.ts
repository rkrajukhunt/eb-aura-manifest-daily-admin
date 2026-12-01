import 'server-only';

import type { AdsRange } from './ads';
import { cachedQuery } from './cache';
import { readOnly, tableExists } from './db';

/**
 * The Ads page's queries (#46). All read-only, all bind parameters, one
 * snapshot per page (see db.ts). Every number traces to one query here:
 *
 *   spend / installs / trials / subscribes / Meta value — meta_ad_insights_daily
 *     (Meta's own attribution; iOS is aggregate SKAN/AEM and moves for 28 days)
 *   signups — auth.users created in the range (all sources)
 *   trials / new paid / revenue (all sources) — revenuecat_metrics_daily
 *   Android attribution — user_attribution ⨝ subscription_state, excluding
 *     sandbox purchases and internal accounts (#14)
 *
 * Tables that don't exist yet (migration not run) read as "not set up", not
 * as an error.
 */

export interface AdsTotals {
  spend: number;
  currency: string;
  impressions: number;
  clicks: number;
  installs: number;
  registrations: number;
  metaTrials: number;
  metaSubscribes: number;
  metaSubscribeValue: number;
}

export interface RevenueCatTotals {
  trials: number;
  newPaid: number;
  revenueUsd: number;
}

export interface AdsDay {
  date: string;
  spend: number;
  trials: number;
  newPaid: number;
}

export interface CampaignRow {
  campaignId: string;
  campaignName: string;
  platform: string;
  spend: number;
  currency: string;
  installs: number;
  trials: number;
  subscribes: number;
  subscribeValue: number;
}

export interface AttributionRow {
  campaignId: string | null;
  campaignName: string | null;
  users: number;
  trials: number;
  paid: number;
}

export interface AdsData {
  ready: { insights: boolean; revenuecat: boolean; attribution: boolean };
  totals: AdsTotals;
  signups: number;
  revenuecat: RevenueCatTotals;
  days: AdsDay[];
  campaigns: CampaignRow[];
  attribution: AttributionRow[];
  insightsAsOf: string | null;
  revenuecatAsOf: string | null;
  timeZone: string;
  generatedAt: string;
}

const EMPTY_TOTALS: AdsTotals = {
  spend: 0,
  currency: 'INR',
  impressions: 0,
  clicks: 0,
  installs: 0,
  registrations: 0,
  metaTrials: 0,
  metaSubscribes: 0,
  metaSubscribeValue: 0,
};

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

export async function getAds(range: AdsRange): Promise<AdsData> {
  // Meta and RevenueCat rows land once a day; the shared short cache keeps tab
  // switches instant (Refresh clears it).
  return cachedQuery(`ads:${range.from}:${range.to}`, () =>
    readOnly(async (query, { timeZone }) => {
      const [insights, revenuecat, attribution] = await Promise.all([
        tableExists(query, 'public.meta_ad_insights_daily'),
        tableExists(query, 'public.revenuecat_metrics_daily'),
        tableExists(query, 'public.user_attribution'),
      ]);
      const args = [range.from, range.to];

      let totals = EMPTY_TOTALS;
      let campaigns: CampaignRow[] = [];
      let insightsAsOf: string | null = null;
      const spendByDay = new Map<string, number>();

      if (insights) {
        const [t] = await query<Record<string, unknown>>(
          `select coalesce(sum(spend), 0) as spend,
                coalesce(min(currency), 'INR') as currency,
                coalesce(sum(impressions), 0) as impressions,
                coalesce(sum(clicks), 0) as clicks,
                coalesce(sum(installs), 0) as installs,
                coalesce(sum(registrations), 0) as registrations,
                coalesce(sum(trials), 0) as trials,
                coalesce(sum(subscribes), 0) as subscribes,
                coalesce(sum(subscribe_value), 0) as subscribe_value,
                max(fetched_at) as as_of
           from public.meta_ad_insights_daily
          where date between $1::date and $2::date`,
          args,
        );
        totals = {
          spend: n(t?.spend),
          currency: String(t?.currency ?? 'INR'),
          impressions: n(t?.impressions),
          clicks: n(t?.clicks),
          installs: n(t?.installs),
          registrations: n(t?.registrations),
          metaTrials: n(t?.trials),
          metaSubscribes: n(t?.subscribes),
          metaSubscribeValue: n(t?.subscribe_value),
        };
        insightsAsOf = (t?.as_of as string | null) ?? null;

        const rows = await query<Record<string, unknown>>(
          `select campaign_id, max(campaign_name) as campaign_name, max(platform) as platform,
                sum(spend) as spend, min(currency) as currency, sum(installs) as installs,
                sum(trials) as trials, sum(subscribes) as subscribes,
                sum(subscribe_value) as subscribe_value
           from public.meta_ad_insights_daily
          where date between $1::date and $2::date
          group by campaign_id
          order by sum(spend) desc
          limit 100`,
          args,
        );
        campaigns = rows.map((r) => ({
          campaignId: String(r.campaign_id),
          campaignName: String(r.campaign_name ?? ''),
          platform: String(r.platform ?? 'unknown'),
          spend: n(r.spend),
          currency: String(r.currency ?? 'INR'),
          installs: n(r.installs),
          trials: n(r.trials),
          subscribes: n(r.subscribes),
          subscribeValue: n(r.subscribe_value),
        }));

        for (const r of await query<{ date: string; spend: unknown }>(
          `select date, sum(spend) as spend from public.meta_ad_insights_daily
          where date between $1::date and $2::date group by date`,
          args,
        )) {
          spendByDay.set(r.date, n(r.spend));
        }
      }

      const [s] = await query<{ signups: unknown }>(
        `select count(*) as signups from auth.users
        where created_at >= $1::date and created_at < ($2::date + 1)`,
        args,
      );

      let rc: RevenueCatTotals = { trials: 0, newPaid: 0, revenueUsd: 0 };
      let revenuecatAsOf: string | null = null;
      const rcByDay = new Map<string, { trials: number; newPaid: number }>();
      if (revenuecat) {
        const rows = await query<Record<string, unknown>>(
          `select date, new_trials, new_paid, revenue_usd, fetched_at
           from public.revenuecat_metrics_daily
          where date between $1::date and $2::date`,
          args,
        );
        for (const r of rows) {
          rc = {
            trials: rc.trials + n(r.new_trials),
            newPaid: rc.newPaid + n(r.new_paid),
            revenueUsd: rc.revenueUsd + n(r.revenue_usd),
          };
          rcByDay.set(String(r.date), { trials: n(r.new_trials), newPaid: n(r.new_paid) });
          const at = r.fetched_at as string | null;
          if (at && (!revenuecatAsOf || at > revenuecatAsOf)) revenuecatAsOf = at;
        }
      }

      const days: AdsDay[] = [];
      for (let t = Date.parse(range.from); t <= Date.parse(range.to); t += 86_400_000) {
        const date = new Date(t).toISOString().slice(0, 10);
        days.push({
          date,
          spend: spendByDay.get(date) ?? 0,
          trials: rcByDay.get(date)?.trials ?? 0,
          newPaid: rcByDay.get(date)?.newPaid ?? 0,
        });
      }

      let attributionRows: AttributionRow[] = [];
      if (attribution) {
        const hasInternal = await tableExists(query, 'public.internal_accounts');
        const rows = await query<Record<string, unknown>>(
          `select ua.campaign_id, max(ua.campaign_name) as campaign_name,
                count(*) as users,
                count(*) filter (where s.period_type = 'trial' or s.entitlement = 'premium') as trials,
                count(*) filter (where s.entitlement = 'premium' and s.period_type is distinct from 'trial') as paid
           from public.user_attribution ua
           left join public.subscription_state s on s.user_id = ua.user_id
          where ua.source = 'meta'
            and ua.created_at >= $1::date and ua.created_at < ($2::date + 1)
            and coalesce(s.is_sandbox, false) = false
            ${hasInternal ? 'and not exists (select 1 from public.internal_accounts ia where ia.user_id = ua.user_id)' : ''}
          group by ua.campaign_id
          order by count(*) desc
          limit 100`,
          args,
        );
        attributionRows = rows.map((r) => ({
          campaignId: (r.campaign_id as string | null) ?? null,
          campaignName: (r.campaign_name as string | null) ?? null,
          users: n(r.users),
          trials: n(r.trials),
          paid: n(r.paid),
        }));
      }

      return {
        ready: { insights, revenuecat, attribution },
        totals,
        signups: n(s?.signups),
        revenuecat: rc,
        days,
        campaigns,
        attribution: attributionRows,
        insightsAsOf,
        revenuecatAsOf,
        timeZone,
        generatedAt: new Date().toISOString(),
      };
    }),
  );
}
