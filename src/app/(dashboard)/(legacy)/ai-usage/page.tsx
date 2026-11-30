import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { StackedColumnChart, type StackSeries } from '@/components/charts';
import { AutoSubmitForm } from '@/components/client';
import { Badge, Card, EmptyState, PageHeader, StatCard, Time, UserCell } from '@/components/ui';
import {
  AI_RANGE_LABELS,
  AI_RANGES,
  aiUsageUrlParams,
  artifactLabel,
  daysBetween,
  formatTokens,
  formatUsd,
  parseAiUsageParams,
  perUser,
  seriesLabel,
  seriesSlot,
  stackCostByArtifact,
  stackTokens,
  TOKEN_SERIES,
  type RawParams,
} from '@/lib/ai-usage';
import { requireAdmin } from '@/lib/auth';
import { formatDateTime, formatDuration, formatNumber, formatPercent } from '@/lib/format';
import { withParams } from '@/lib/params';
import { getAiUsage, getTtsUsage, type AiBreakdownRow, type TtsBreakdownRow } from '@/lib/queries';

export const metadata: Metadata = { title: 'AI usage' };

function dayTick(day: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${day}T12:00:00Z`));
}

function dayTitle(day: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${day}T12:00:00Z`));
}

/** Roughly six ticks whatever the range length, last day always labelled. */
function tickEvery(n: number): number {
  return Math.max(1, Math.ceil(n / 6));
}

export default async function AiUsagePage({ searchParams }: { searchParams: Promise<RawParams> }) {
  await requireAdmin();
  const params = parseAiUsageParams(await searchParams);
  const [data, tts] = await Promise.all([getAiUsage(params), getTtsUsage(params)]);

  if (!data.available) {
    return (
      <>
        <PageHeader title="AI usage" />
        <div className="notice notice-warn" role="status">
          <strong>LLM usage tracking isn&apos;t set up yet on this database.</strong>
          <p>
            Apply migration <code>20261126010000_llm_usage</code> (ticket #32) and deploy the
            backend that writes to it. This page fills in from the next LLM call.
          </p>
        </div>
      </>
    );
  }

  const { totals } = data;
  const now = Date.parse(data.generatedAt);
  const days = daysBetween(params.from, params.to);
  const every = tickEvery(days.length);
  const costStack = stackCostByArtifact(data.dailyCost, days);
  const costSeries: StackSeries[] = costStack.keys.map((key) => ({
    key,
    label: seriesLabel(key),
    slot: seriesSlot(key),
  }));
  const tokenDays = stackTokens(data.dailyTokens, days);
  const tokenSeries: StackSeries[] = TOKEN_SERIES.map((s) => ({ ...s }));
  const column = (i: number, day: string) =>
    i % every === 0 || i === days.length - 1 ? dayTick(day) : '';

  const url = aiUsageUrlParams(params);
  const filtered = params.artifact !== 'all' || params.model !== 'all';
  const rangeText =
    params.from === params.to
      ? `${dayTitle(params.from)} (UTC)`
      : `${dayTitle(params.from)} – ${dayTitle(params.to)} (UTC)`;
  const costPerActive = perUser(data.scopedCost, data.activeUsers);

  return (
    <>
      <PageHeader
        title="AI usage"
        subtitle={`LLM calls, tokens and cost · ${rangeText}${filtered ? ' · filtered' : ''}`}
      />

      <Card flush>
        <AutoSubmitForm action="/ai-usage" className="filters">
          <label className="field">
            <span className="field-label">Range</span>
            <select className="input" name="range" defaultValue={params.range}>
              {AI_RANGES.map((r) => (
                <option key={r} value={r}>
                  {AI_RANGE_LABELS[r]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">From (custom)</span>
            <input className="input" type="date" name="from" defaultValue={params.from} />
          </label>
          <label className="field">
            <span className="field-label">To (custom)</span>
            <input className="input" type="date" name="to" defaultValue={params.to} />
          </label>
          <label className="field">
            <span className="field-label">Artifact</span>
            <select className="input" name="artifact" defaultValue={params.artifact}>
              <option value="all">All artifacts</option>
              {data.options.artifacts.map((a) => (
                <option key={a} value={a}>
                  {artifactLabel(a)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Model</span>
            <select className="input" name="model" defaultValue={params.model}>
              <option value="all">All models</option>
              {data.options.models.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <label className="toggle filters-toggle">
            <input
              type="checkbox"
              name="internal"
              value="1"
              defaultChecked={params.includeInternal}
            />
            <span>Include test accounts</span>
          </label>
          <div className="filters-actions">
            <button type="submit" className="button button-primary">
              Apply
            </button>
            {Object.values(url).some(Boolean) && (
              <Link href="/ai-usage" className="button button-ghost">
                Reset
              </Link>
            )}
          </div>
        </AutoSubmitForm>
      </Card>

      {data.unpriced.length > 0 && (
        <div className="notice notice-warn" role="status">
          <strong>Some calls have no cost: their model isn&apos;t in the price table.</strong>
          <p>
            {data.unpriced.map((u) => `${u.model} (${formatNumber(u.calls)} calls)`).join(', ')}.
            Add the model to <code>apps/backend/src/providers/llm/llm-pricing.ts</code>. Totals
            below leave these calls out of cost.
          </p>
        </div>
      )}

      <div className="stats">
        <StatCard
          label="Total cost"
          value={formatUsd(totals.cost)}
          hint={`${formatUsd(perUser(totals.cost, totals.calls))} per call`}
          tone="ember"
        />
        <StatCard
          label="Calls"
          value={formatNumber(totals.calls)}
          hint={`${formatNumber(totals.failed)} failed · ${formatPercent(totals.failed, totals.calls)}`}
        />
        <StatCard
          label="Tokens"
          value={formatTokens(totals.total)}
          hint={`${formatTokens(totals.input)} in · ${formatTokens(totals.output)} out`}
        />
        <StatCard
          label="Cost per active user"
          value={formatUsd(costPerActive)}
          hint={`${formatNumber(data.activeUsers)} active ${data.activeUsers === 1 ? 'person' : 'people'}${params.includeInternal ? '' : ' · test accounts left out'}`}
          tone="gold"
        />
      </div>

      <div className="stats">
        <StatCard
          label="Failure rate"
          value={formatPercent(totals.failed, totals.calls)}
          hint={data.errorCodes[0] ? `Most common: ${data.errorCodes[0].code}` : 'No failures'}
        />
        <StatCard
          label="Average latency"
          value={formatDuration(totals.avgLatencyMs)}
          hint="All calls, failures included"
        />
        <StatCard
          label="Cached input"
          value={formatPercent(totals.cached, totals.input)}
          hint={`${formatTokens(totals.cached)} of ${formatTokens(totals.input)} input tokens`}
        />
        <StatCard
          label="Reasoning share"
          value={formatPercent(totals.reasoning, totals.output)}
          hint={`${formatTokens(totals.reasoning)} of ${formatTokens(totals.output)} output tokens`}
        />
      </div>

      <div className="grid grid-2">
        <Card title="Cost per day" description="Stacked by artifact · UTC days">
          {totals.calls === 0 ? (
            <EmptyState title="No LLM calls in this range" />
          ) : (
            <StackedColumnChart
              caption="LLM cost per UTC day by artifact"
              format={formatUsd}
              series={costSeries}
              data={costStack.days.map((d, i) => ({
                key: d.day,
                label: column(i, d.day),
                title: dayTitle(d.day),
                segments: d.segments,
                total: d.total,
              }))}
            />
          )}
        </Card>
        <Card
          title="Tokens per day"
          description="Cached is part of input, reasoning is part of output · UTC days"
        >
          {totals.calls === 0 ? (
            <EmptyState title="No LLM calls in this range" />
          ) : (
            <StackedColumnChart
              caption="LLM tokens per UTC day by kind"
              format={formatTokens}
              series={tokenSeries}
              data={tokenDays.map((d, i) => ({
                key: d.day,
                label: column(i, d.day),
                title: dayTitle(d.day),
                segments: d.segments,
                total: d.total,
              }))}
            />
          )}
        </Card>
      </div>

      <Card
        title="By artifact"
        description="What each kind of generation costs · latency over successful calls"
        flush
      >
        <BreakdownTable rows={data.byArtifact} label="Artifact" render={artifactLabel} />
      </Card>

      <Card
        title="By model"
        description="Compare models after a switch (e.g. GPT-4.1 → GPT-6) · cache = cached ÷ input tokens"
        flush
      >
        <BreakdownTable
          rows={data.byModel}
          label="Model"
          render={(m) => <span className="mono">{m}</span>}
          showCache
        />
      </Card>

      <div className="grid grid-2">
        <Card
          title="Failures"
          description={`${formatNumber(totals.failed)} failed calls in range · latest 25`}
          flush
        >
          {data.recentFailures.length === 0 ? (
            <EmptyState title="No failed calls">Every LLM call in this range succeeded.</EmptyState>
          ) : (
            <>
              <p className="card-inline badges">
                {data.errorCodes.map((e) => (
                  <Badge key={e.code} tone="danger">
                    {e.code} · {formatNumber(e.calls)}
                  </Badge>
                ))}
              </p>
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th scope="col">When</th>
                      <th scope="col">Artifact</th>
                      <th scope="col">Model</th>
                      <th scope="col">Error</th>
                      <th scope="col" className="num">
                        Took
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentFailures.map((f) => (
                      <tr key={f.id}>
                        <td className="nowrap muted">
                          <Time iso={f.at} timeZone="UTC" now={now} />
                        </td>
                        <td>
                          {f.user_id ? (
                            <Link href={`/users/${f.user_id}`} className="link-quiet">
                              {artifactLabel(f.artifact)}
                            </Link>
                          ) : (
                            artifactLabel(f.artifact)
                          )}
                        </td>
                        <td className="mono small">{f.model}</td>
                        <td>
                          <Badge tone="danger">{f.error_code ?? 'unknown'}</Badge>
                        </td>
                        <td className="num">{formatDuration(f.latency_ms)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Card>

        <Card
          title="Top users by cost"
          description={
            params.includeInternal
              ? 'Test accounts included'
              : 'Customers only · test accounts left out'
          }
          flush
        >
          {data.topUsers.length === 0 ? (
            <EmptyState title="No per-user calls in this range" />
          ) : (
            <div className="table-wrap">
              <table className="table table-compact">
                <thead>
                  <tr>
                    <th scope="col">User</th>
                    <th scope="col" className="num">
                      Calls
                    </th>
                    <th scope="col" className="num">
                      Tokens
                    </th>
                    <th scope="col" className="num">
                      Cost
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.topUsers.map((u) => (
                    <tr key={u.user_id}>
                      <td>
                        <UserCell id={u.user_id} name={u.name} email={u.email} />
                        {u.is_test && <Badge tone="olive">test</Badge>}
                      </td>
                      <td className="num">{formatNumber(u.calls)}</td>
                      <td className="num">{formatTokens(u.tokens)}</td>
                      <td className="num">{formatUsd(u.cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <h2>Voice (TTS)</h2>
      {!tts.available ? (
        <Card>
          <EmptyState title="Voice usage isn't available yet">
            Apply migration <code>20261130020000_voice_usage_voice_choice</code> and deploy the
            backend that writes to it.
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="stats">
            <StatCard
              label="Fell back to OpenAI"
              value={formatPercent(tts.totals.fallbacks, tts.totals.calls)}
              hint={`${formatNumber(tts.totals.fallbacks)} of ${formatNumber(tts.totals.calls)} calls: ElevenLabs failed, OpenAI made the audio`}
              tone={tts.totals.fallbacks > 0 ? 'ember' : 'default'}
            />
            <StatCard
              label="Voice calls"
              value={formatNumber(tts.totals.calls)}
              hint={`${formatNumber(tts.totals.errors)} errors`}
            />
            <StatCard
              label="Characters"
              value={formatNumber(tts.totals.characters)}
              hint={`${formatNumber(Math.round(tts.totals.credits))} ElevenLabs credits`}
            />
            <StatCard
              label="Median latency"
              value={formatDuration(tts.totals.p50Ms)}
              hint="Successful calls"
            />
          </div>
          <div className="grid grid-2">
            <Card title="By voice" description="Voice key per call" flush>
              <TtsTable rows={tts.byVoice} label="Voice" />
            </Card>
            <Card title="By provider / model" flush>
              <TtsTable rows={tts.byProvider} label="Provider / model" />
            </Card>
          </div>
          <Card
            title="Voice errors"
            description={`${formatNumber(tts.totals.errors)} failed calls in range · latest 20`}
            flush
          >
            {tts.recentErrors.length === 0 ? (
              <EmptyState title="No failed voice calls">
                Every voice call in this range succeeded.
              </EmptyState>
            ) : (
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th scope="col">When</th>
                      <th scope="col">Voice</th>
                      <th scope="col">Provider</th>
                      <th scope="col">Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tts.recentErrors.map((e) => (
                      <tr key={e.id}>
                        <td className="nowrap muted">
                          <Time iso={e.at} timeZone="UTC" now={now} />
                        </td>
                        <td className="mono small">{e.voice_key ?? 'none'}</td>
                        <td className="mono small">
                          {e.provider} / {e.model ?? '?'}
                        </td>
                        <td>
                          <Badge tone="danger">{e.error_code ?? 'unknown'}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      <p className="footnote">
        One row per LLM call, written by the backend (#32). Cost is the OpenAI list price at the
        time of the call, from <code>llm-pricing.ts</code>. Totals and charts use UTC days. No
        prompt, answer or anything a user wrote is stored. Updated{' '}
        {formatDateTime(data.generatedAt, 'UTC')} UTC ·{' '}
        <Link href={`/ai-usage${withParams(url, {})}`} className="link">
          refresh
        </Link>
      </p>
    </>
  );
}

function BreakdownTable({
  rows,
  label,
  render,
  showCache,
}: {
  rows: AiBreakdownRow[];
  label: string;
  render: (key: string) => ReactNode;
  showCache?: boolean;
}) {
  if (rows.length === 0) return <EmptyState title="No LLM calls in this range" />;
  return (
    <div className="table-wrap">
      <table className="table table-compact">
        <thead>
          <tr>
            <th scope="col">{label}</th>
            <th scope="col" className="num">
              Calls
            </th>
            <th scope="col" className="num">
              Avg in / out
            </th>
            {showCache && (
              <th scope="col" className="num">
                Cache
              </th>
            )}
            <th scope="col" className="num">
              Cost
            </th>
            <th scope="col" className="num">
              Per call
            </th>
            <th scope="col" className="num">
              Failed
            </th>
            <th scope="col" className="num">
              p50
            </th>
            <th scope="col" className="num">
              p95
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td>{render(r.key)}</td>
              <td className="num">{formatNumber(r.calls)}</td>
              <td className="num nowrap">
                {formatNumber(Math.round(r.input / Math.max(1, r.calls)))} /{' '}
                {formatNumber(Math.round(r.output / Math.max(1, r.calls)))}
              </td>
              {showCache && <td className="num">{formatPercent(r.cached, r.input)}</td>}
              <td className="num">{formatUsd(r.cost)}</td>
              <td className="num">{formatUsd(perUser(r.cost, r.calls))}</td>
              <td className={`num${r.failed > 0 ? ' text-danger' : ''}`}>
                {formatPercent(r.failed, r.calls)}
              </td>
              <td className="num">{formatDuration(r.p50Ms)}</td>
              <td className="num">{formatDuration(r.p95Ms)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TtsTable({ rows, label }: { rows: TtsBreakdownRow[]; label: string }) {
  if (rows.length === 0) return <EmptyState title="No voice calls in this range" />;
  return (
    <div className="table-wrap">
      <table className="table table-compact">
        <thead>
          <tr>
            <th scope="col">{label}</th>
            <th scope="col" className="num">
              Calls
            </th>
            <th scope="col" className="num">
              Characters
            </th>
            <th scope="col" className="num">
              Credits
            </th>
            <th scope="col" className="num">
              Errors
            </th>
            <th scope="col" className="num">
              Fallbacks
            </th>
            <th scope="col" className="num">
              p50
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="mono small">{r.key}</td>
              <td className="num">{formatNumber(r.calls)}</td>
              <td className="num">{formatNumber(r.characters)}</td>
              <td className="num">{formatNumber(Math.round(r.credits))}</td>
              <td className={`num${r.errors > 0 ? ' text-danger' : ''}`}>
                {formatNumber(r.errors)}
              </td>
              <td className="num">{formatNumber(r.fallbacks)}</td>
              <td className="num">{formatDuration(r.p50Ms)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
