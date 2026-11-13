'use client';

import { useActionState, useState } from 'react';

import {
  MESSAGE_MAX,
  PLATFORM_LABELS,
  raisesMinimum,
  type AppConfigField,
  type AppConfigRow,
} from '@/lib/app-config';

import { saveAppConfig, type AppConfigFormState } from './actions';

const initial: AppConfigFormState = { status: 'idle', message: null, errors: {} };

type Values = Pick<AppConfigRow, 'minVersion' | 'latestVersion' | 'storeUrl'> & { message: string };

const fromRow = (row: AppConfigRow): Values => ({
  minVersion: row.minVersion,
  latestVersion: row.latestVersion,
  storeUrl: row.storeUrl,
  message: row.message ?? '',
});

/**
 * One platform's edit form. Inputs are controlled so a rejected save keeps
 * what was typed; after a save, the page re-renders with the new row and the
 * form picks it up (new revision → fresh values).
 */
export function AppConfigForm({ row }: { row: AppConfigRow }) {
  const [state, action, pending] = useActionState(saveAppConfig, initial);
  const [values, setValues] = useState(() => fromRow(row));
  const [confirmed, setConfirmed] = useState(false);

  // Adopt the saved row when the server sends a new revision (after a save).
  const [loadedRevision, setLoadedRevision] = useState(row.revision);
  if (row.revision !== loadedRevision) {
    setLoadedRevision(row.revision);
    setValues(fromRow(row));
    setConfirmed(false);
  }

  const set = (field: keyof Values) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [field]: event.target.value }));

  const raising = raisesMinimum(row.minVersion, values.minVersion.trim());
  const id = (field: AppConfigField) => `${row.platform}-${field}`;
  const errorFor = (field: AppConfigField) =>
    state.errors[field] ? (
      <span id={id(field)} className="field-error" role="alert">
        {state.errors[field]}
      </span>
    ) : null;
  const invalid = (field: AppConfigField) =>
    state.errors[field] ? { 'aria-invalid': true, 'aria-describedby': id(field) } : {};

  return (
    <form action={action} className="config-form">
      <input type="hidden" name="platform" value={row.platform} />
      <input type="hidden" name="revision" value={row.revision} />

      <div className="config-row">
        <label className="field field-grow">
          <span className="field-label">Minimum version</span>
          <input
            className="input mono"
            name="minVersion"
            value={values.minVersion}
            onChange={set('minVersion')}
            inputMode="decimal"
            autoComplete="off"
            required
            {...invalid('minVersion')}
          />
          <span className="field-hint">Below this: blocked until they update.</span>
          {errorFor('minVersion')}
        </label>
        <label className="field field-grow">
          <span className="field-label">Latest version</span>
          <input
            className="input mono"
            name="latestVersion"
            value={values.latestVersion}
            onChange={set('latestVersion')}
            inputMode="decimal"
            autoComplete="off"
            required
            {...invalid('latestVersion')}
          />
          <span className="field-hint">Below this: asked to update (they can say later).</span>
          {errorFor('latestVersion')}
        </label>
      </div>

      <label className="field">
        <span className="field-label">Store link</span>
        <input
          className="input"
          name="storeUrl"
          type="url"
          value={values.storeUrl}
          onChange={set('storeUrl')}
          autoComplete="off"
          required
          {...invalid('storeUrl')}
        />
        {errorFor('storeUrl')}
      </label>

      <label className="field">
        <span className="field-label">
          Message <span className="muted">(optional)</span>
        </span>
        <textarea
          className="input textarea"
          name="message"
          rows={3}
          maxLength={MESSAGE_MAX}
          value={values.message}
          onChange={set('message')}
          placeholder="Leave empty to use the app’s own wording."
          {...invalid('message')}
        />
        <span className="field-hint">
          Replaces the body text on the update screen and sheet. {values.message.length}/
          {MESSAGE_MAX}
        </span>
        {errorFor('message')}
      </label>

      {raising && (
        <div className="notice notice-warn config-confirm">
          <label className="check">
            <input
              type="checkbox"
              name="confirmRaise"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            <span>
              I understand every {PLATFORM_LABELS[row.platform]} build below{' '}
              <strong className="mono">{values.minVersion.trim()}</strong> will be blocked within
              about a minute, until it is updated from the store.
            </span>
          </label>
          {errorFor('confirmRaise')}
        </div>
      )}

      <div className="config-actions">
        <button
          type="submit"
          className="button button-primary"
          disabled={pending || (raising && !confirmed)}
        >
          {pending ? 'Saving…' : `Save ${PLATFORM_LABELS[row.platform]}`}
        </button>
        {state.message && (
          <p
            className={state.status === 'saved' ? 'form-success' : 'form-error'}
            role={state.status === 'saved' ? 'status' : 'alert'}
          >
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
