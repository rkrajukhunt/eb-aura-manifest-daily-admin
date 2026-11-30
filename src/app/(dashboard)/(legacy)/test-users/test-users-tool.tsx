'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';

import {
  BLOCK_LABELS,
  candidateReasons,
  chunk,
  confirmMatches,
  describeCounts,
  MAX_USERS_PER_RUN,
  OUTCOME_LABELS,
  totalRows,
  WARNING_LABELS,
  type Candidate,
  type Preview,
  type PurgeMode,
  type PurgeOptions,
  type UserResult,
} from '@/lib/test-users';

import { executeChunkAction, previewAction } from './actions';

type Phase = 'select' | 'preview' | 'running' | 'done';

const NO_OPTIONS: PurgeOptions = { llmUsage: false, installs: false, revenueCat: false };

function who(user: Pick<Candidate, 'name' | 'email' | 'userId'>): string {
  return user.name?.trim() || user.email || user.userId.slice(0, 8);
}

function shortDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toISOString().slice(0, 10);
}

/**
 * The Test users workflow (#62): select → preview (dry run) → type to confirm
 * → per-user result. Every step goes through the backend, which re-checks
 * each user; this component only collects the admin's intent.
 *
 * Runs are sent in chunks of 5 users, so a long run never hits a proxy
 * timeout and a dropped connection can be continued from where it stopped.
 */
export function TestUsersTool({
  users,
  defaultActor = null,
}: {
  users: Candidate[];
  /** The Google email when signed in with Google; the server uses it either way. */
  defaultActor?: string | null;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>('select');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<PurgeMode>('delete');
  const [options, setOptions] = useState<PurgeOptions>(NO_OPTIONS);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [actor, setActor] = useState(defaultActor ?? '');
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<UserResult[]>([]);
  const [actionId, setActionId] = useState<string | undefined>(undefined);
  const [pending, startTransition] = useTransition();

  const byId = useMemo(() => new Map(users.map((u) => [u.userId, u])), [users]);
  const allOnPage = users.length > 0 && users.every((u) => selected.has(u.userId));

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_USERS_PER_RUN) next.add(id);
      return next;
    });

  const toggleAll = () =>
    setSelected(
      allOnPage ? new Set() : new Set(users.slice(0, MAX_USERS_PER_RUN).map((u) => u.userId)),
    );

  const reset = () => {
    setPhase('select');
    setPreview(null);
    setTyped('');
    setError(null);
    setResults([]);
    setActionId(undefined);
  };

  const runPreview = () => {
    setError(null);
    startTransition(async () => {
      const result = await previewAction(mode, [...selected], options);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setPreview(result.value);
      setTyped('');
      setPhase('preview');
    });
  };

  /** Sends every not-yet-processed user, chunk by chunk. Also used to continue after an error. */
  const run = () => {
    if (!preview?.token || !preview.confirmPhrase) return;
    const token = preview.token;
    const confirm = typed.trim();
    const done = new Set(results.map((r) => r.userId));
    const remaining = preview.users
      .filter((u) => u.allowed && !done.has(u.userId))
      .map((u) => u.userId);

    setError(null);
    setPhase('running');
    startTransition(async () => {
      let currentAction = actionId;
      for (const ids of chunk(remaining)) {
        const result = await executeChunkAction({
          token,
          confirm,
          actor,
          userIds: ids,
          ...(currentAction ? { actionId: currentAction } : {}),
        });
        if (!result.ok) {
          // Stop here; "Continue" resumes with the users that have no result yet.
          setError(result.message);
          setPhase('preview');
          return;
        }
        currentAction = result.value.actionId;
        setActionId(currentAction);
        setResults((current) => [...current, ...result.value.results]);
      }
      setPhase('done');
      router.refresh();
    });
  };

  // ── Done / running ──────────────────────────────────────────────────────
  if (phase === 'running' || phase === 'done') {
    const total = preview?.allowedCount ?? 0;
    const failed = results.filter((r) => !r.ok).length;
    return (
      <section className="card">
        <div className="card-head">
          <div>
            <h2 className="card-title">
              {phase === 'running'
                ? `Working… ${results.length} of ${total}`
                : failed === 0
                  ? `Done: ${results.length} of ${total} succeeded`
                  : `Finished with ${failed} problem${failed === 1 ? '' : 's'}`}
            </h2>
            <p className="card-description">
              Recorded in the audit log{actionId ? ` as ${actionId.slice(0, 8)}` : ''}.
            </p>
          </div>
          {phase === 'done' && (
            <button type="button" className="button button-ghost" onClick={reset}>
              Start over
            </button>
          )}
        </div>
        <ResultTable results={results} byId={byId} preview={preview} />
      </section>
    );
  }

  // ── Preview ────────────────────────────────────────────────────────────
  if (phase === 'preview' && preview) {
    const allowed = preview.users.filter((u) => u.allowed);
    const blocked = preview.users.filter((u) => !u.allowed);
    const done = new Set(results.map((r) => r.userId));
    const rows = allowed.reduce((sum, u) => sum + totalRows(u), 0);
    const verb = preview.mode === 'delete' ? 'Delete' : 'Remove the sandbox purchase of';
    const canRun =
      Boolean(preview.token) && confirmMatches(typed, preview.confirmPhrase) && actor.trim() !== '';

    return (
      <section className="card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Preview (nothing has been changed yet)</h2>
            <p className="card-description">
              {preview.mode === 'delete'
                ? `${allowed.length} of ${preview.users.length + preview.notFound.length} selected can be deleted: ${rows.toLocaleString()} rows and files in total.`
                : `${allowed.length} of ${preview.users.length + preview.notFound.length} selected have a sandbox purchase that can be removed. Everything else stays.`}
              {preview.expiresAt &&
                ` This preview expires at ${new Date(preview.expiresAt).toLocaleTimeString()}.`}
            </p>
          </div>
          <button type="button" className="button button-ghost" onClick={reset} disabled={pending}>
            ← Back
          </button>
        </div>

        <div className="card-body">
          {preview.notFound.length > 0 && (
            <div className="notice notice-warn">
              {preview.notFound.length} selected account(s) are no longer test users or no longer
              exist, and were left out.
            </div>
          )}

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Result</th>
                  <th>{preview.mode === 'delete' ? 'Will be deleted' : 'Will change'}</th>
                </tr>
              </thead>
              <tbody>
                {[...allowed, ...blocked].map((user) => (
                  <tr key={user.userId}>
                    <td>
                      <Link href={`/users/${user.userId}`}>{who(user)}</Link>
                      <div className="muted mono">{user.email ?? user.userId}</div>
                      <div className="badges">
                        {candidateReasons(user).map((r) => (
                          <span key={r} className="badge badge-olive">
                            {r}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>
                      {user.allowed ? (
                        <span className="badge badge-danger">
                          {done.has(user.userId)
                            ? 'Done'
                            : preview.mode === 'delete'
                              ? 'Will delete'
                              : 'Will reset'}
                        </span>
                      ) : (
                        <>
                          <span className="badge badge-success">Protected: skipped</span>
                          <p className="field-hint">
                            {BLOCK_LABELS[user.blockedReason ?? ''] ?? user.blockedReason}
                          </p>
                        </>
                      )}
                      {user.warnings.map((w) => (
                        <p key={w} className="field-hint">
                          ⚠ {WARNING_LABELS[w] ?? w}
                        </p>
                      ))}
                    </td>
                    <td>
                      {user.allowed ? (
                        <ul className="count-list">
                          {describeCounts(user.counts).map((c) => (
                            <li key={c.label}>
                              <span className="mono">{c.count.toLocaleString()}</span> {c.label}
                            </li>
                          ))}
                          {preview.mode === 'delete' && (
                            <li>
                              <span className="mono">
                                {user.storageFiles.toLocaleString()}
                                {user.storageFilesCapped ? '+' : ''}
                              </span>{' '}
                              Audio files
                            </li>
                          )}
                          {preview.mode === 'delete' && <li>Login account</li>}
                        </ul>
                      ) : (
                        <span className="muted">Nothing</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {preview.token && preview.confirmPhrase ? (
            <div
              className={`notice ${preview.mode === 'delete' ? 'notice-danger' : 'notice-warn'} confirm-box`}
            >
              <strong>
                {verb} {allowed.length} {allowed.length === 1 ? 'user' : 'users'}?{' '}
                {preview.mode === 'delete' && 'This cannot be undone.'}
              </strong>
              <div className="config-row">
                <label className="field field-grow">
                  <span className="field-label">Your name (for the audit log)</span>
                  <input
                    className="input"
                    value={actor}
                    onChange={(e) => setActor(e.target.value)}
                    maxLength={100}
                    autoComplete="name"
                  />
                </label>
                <label className="field field-grow">
                  <span className="field-label">
                    Type <strong className="mono">{preview.confirmPhrase}</strong> to confirm
                  </span>
                  <input
                    className="input mono"
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
              </div>
              <div className="config-actions">
                <button
                  type="button"
                  className="button button-danger"
                  onClick={run}
                  disabled={!canRun || pending}
                >
                  {pending
                    ? 'Working…'
                    : results.length > 0
                      ? `Continue (${allowed.length - results.length} left)`
                      : `${preview.mode === 'delete' ? 'Delete' : 'Reset'} ${allowed.length} ${allowed.length === 1 ? 'user' : 'users'}`}
                </button>
                {error && (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="notice">
              Nobody in this selection can be {preview.mode === 'delete' ? 'deleted' : 'reset'}. Go
              back and choose others.
            </div>
          )}

          {results.length > 0 && <ResultTable results={results} byId={byId} preview={preview} />}
        </div>
      </section>
    );
  }

  // ── Select ─────────────────────────────────────────────────────────────
  return (
    <>
      <section className="card">
        <div className="card-body card-body-flush">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select everyone on this page"
                      checked={allOnPage}
                      onChange={toggleAll}
                    />
                  </th>
                  <th>User</th>
                  <th>Why it’s listed</th>
                  <th>Subscription (our mirror)</th>
                  <th>Signed up</th>
                  <th>Last sign-in</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.userId}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${who(user)}`}
                        checked={selected.has(user.userId)}
                        onChange={() => toggle(user.userId)}
                      />
                    </td>
                    <td>
                      <Link href={`/users/${user.userId}`}>{who(user)}</Link>
                      <div className="muted mono">{user.email ?? user.userId}</div>
                    </td>
                    <td>
                      <div className="badges">
                        {candidateReasons(user).map((r) => (
                          <span key={r} className="badge badge-olive">
                            {r}
                          </span>
                        ))}
                      </div>
                      {user.internalNote && <div className="field-hint">{user.internalNote}</div>}
                    </td>
                    <td>
                      {user.entitlement ?? <span className="muted">none</span>}
                      {user.productId && <div className="muted mono">{user.productId}</div>}
                      {user.expiresAt && (
                        <div className="muted">until {shortDate(user.expiresAt)}</div>
                      )}
                    </td>
                    <td>{shortDate(user.createdAt)}</td>
                    <td>{shortDate(user.lastSignInAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h2 className="card-title">
              {selected.size} selected
              {selected.size >= MAX_USERS_PER_RUN ? ` (the most per run)` : ''}
            </h2>
            <p className="card-description">
              Preview first: it shows exactly what would go, and changes nothing.
            </p>
          </div>
        </div>
        <div className="card-body">
          <fieldset className="mode-picker">
            <legend className="field-label">What to do</legend>
            <label className="check">
              <input
                type="radio"
                name="mode"
                checked={mode === 'delete'}
                onChange={() => {
                  setMode('delete');
                  setOptions(NO_OPTIONS);
                }}
              />
              <span>
                <strong>Delete the test account completely</strong>, exactly like “Delete account”
                in the app: recordings, every table, the login.
              </span>
            </label>
            {mode === 'delete' && (
              <div className="mode-options">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={options.installs}
                    onChange={(e) => setOptions({ ...options, installs: e.target.checked })}
                  />
                  <span>
                    Also delete app installs only these users ever used (keeps test phones out of
                    the device stats). Installs shared with another account are always kept.
                  </span>
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={options.llmUsage}
                    onChange={(e) => setOptions({ ...options, llmUsage: e.target.checked })}
                  />
                  <span>
                    Also delete their LLM usage rows (keeps test traffic out of AI cost). Normally
                    they’re kept without a user. Has no effect until the AI usage table (#32) is
                    deployed.
                  </span>
                </label>
              </div>
            )}
            <label className="check">
              <input
                type="radio"
                name="mode"
                checked={mode === 'reset'}
                onChange={() => {
                  setMode('reset');
                  setOptions(NO_OPTIONS);
                }}
              />
              <span>
                <strong>Remove only the sandbox purchase</strong> and keep the account (for a tester
                who is also a real user, like the team).
              </span>
            </label>
            {mode === 'reset' && (
              <div className="mode-options">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={options.revenueCat}
                    onChange={(e) => setOptions({ ...options, revenueCat: e.target.checked })}
                  />
                  <span>
                    Also delete their RevenueCat customer, so an active sandbox subscription doesn’t
                    sync back. Skipped for anyone with real purchase history.
                  </span>
                </label>
              </div>
            )}
          </fieldset>

          <div className="config-actions">
            <button
              type="button"
              className="button button-primary"
              onClick={runPreview}
              disabled={selected.size === 0 || pending}
            >
              {pending ? 'Checking…' : `Preview ${selected.size || ''} selected`}
            </button>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
          </div>
        </div>
      </section>
    </>
  );
}

function ResultTable({
  results,
  byId,
  preview,
}: {
  results: UserResult[];
  byId: Map<string, Candidate>;
  preview: Preview | null;
}) {
  const previewed = new Map(preview?.users.map((u) => [u.userId, u]) ?? []);
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>User</th>
            <th>Result</th>
            <th>Removed</th>
          </tr>
        </thead>
        <tbody>
          {results.map((r) => {
            const user = previewed.get(r.userId) ?? byId.get(r.userId);
            return (
              <tr key={r.userId}>
                <td>
                  {user ? who(user) : r.userId.slice(0, 8)}
                  <div className="muted mono">{user?.email ?? r.userId}</div>
                </td>
                <td>
                  <span className={`badge ${r.ok ? 'badge-success' : 'badge-danger'}`}>
                    {r.ok ? '✓' : '✗'} {OUTCOME_LABELS[r.outcome] ?? r.outcome}
                  </span>
                </td>
                <td>
                  {describeCounts(r.counts)
                    .map((c) => `${c.count} ${c.label}`)
                    .join(' · ') || <span className="muted">—</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
