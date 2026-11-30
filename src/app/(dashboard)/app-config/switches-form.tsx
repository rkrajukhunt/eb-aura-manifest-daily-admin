'use client';

import { useActionState, useState } from 'react';

import {
  ACTOR_MAX,
  SWITCH_MESSAGE_MAX,
  TTS_PROVIDER_LABELS,
  TTS_PROVIDERS,
  type AppSwitchesRow,
  type SwitchField,
} from '@/lib/switches';

import { saveAppSwitches, type SwitchesFormState } from './switches-actions';

const initial: SwitchesFormState = { status: 'idle', message: null, errors: {} };

interface Values {
  maintenanceEnabled: boolean;
  maintenanceMessage: string;
  ambientMusicEnabled: boolean;
  generationPaused: boolean;
  generationPausedMessage: string;
  ttsProvider: string;
}

const fromRow = (row: AppSwitchesRow): Values => ({
  maintenanceEnabled: row.maintenanceEnabled,
  maintenanceMessage: row.maintenanceMessage ?? '',
  ambientMusicEnabled: row.ambientMusicEnabled,
  generationPaused: row.generationPaused,
  generationPausedMessage: row.generationPausedMessage ?? '',
  ttsProvider: row.ttsProvider ?? 'default',
});

/**
 * The kill switches (#28 item 9). Controlled inputs, so a rejected save keeps
 * what was typed; a new revision after a save loads the saved values.
 */
export function SwitchesForm({ row }: { row: AppSwitchesRow }) {
  const [state, action, pending] = useActionState(saveAppSwitches, initial);
  const [values, setValues] = useState(() => fromRow(row));
  const [actor, setActor] = useState('');

  const [loadedRevision, setLoadedRevision] = useState(row.revision);
  if (row.revision !== loadedRevision) {
    setLoadedRevision(row.revision);
    setValues(fromRow(row));
  }

  const toggle = (field: keyof Values) => (event: { target: { checked: boolean } }) =>
    setValues((current) => ({ ...current, [field]: event.target.checked }));
  const set = (field: keyof Values) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [field]: event.target.value }));
  const errorFor = (field: SwitchField) =>
    state.errors[field] ? (
      <span className="field-error" role="alert">
        {state.errors[field]}
      </span>
    ) : null;

  return (
    <form action={action} className="config-form">
      <input type="hidden" name="revision" value={row.revision} />

      <label className="check">
        <input
          type="checkbox"
          name="maintenanceEnabled"
          checked={values.maintenanceEnabled}
          onChange={toggle('maintenanceEnabled')}
        />
        <span>
          <strong>Maintenance banner</strong> — a line across the top of the app. It never blocks
          anyone.
        </span>
      </label>
      {values.maintenanceEnabled && (
        <label className="field">
          <span className="field-label">
            Banner text <span className="muted">(optional)</span>
          </span>
          <textarea
            className="input textarea"
            name="maintenanceMessage"
            rows={2}
            maxLength={SWITCH_MESSAGE_MAX}
            value={values.maintenanceMessage}
            onChange={set('maintenanceMessage')}
            placeholder="Leave empty for the app’s own gentle wording."
          />
          {errorFor('maintenanceMessage')}
        </label>
      )}
      {!values.maintenanceEnabled && (
        <input type="hidden" name="maintenanceMessage" value={values.maintenanceMessage} />
      )}

      <label className="check">
        <input
          type="checkbox"
          name="ambientMusicEnabled"
          checked={values.ambientMusicEnabled}
          onChange={toggle('ambientMusicEnabled')}
        />
        <span>
          <strong>Ambient music</strong> — off means every moment plays voice only, whatever each
          person chose.
        </span>
      </label>

      <label className="check">
        <input
          type="checkbox"
          name="generationPaused"
          checked={values.generationPaused}
          onChange={toggle('generationPaused')}
        />
        <span>
          <strong>Pause new generation</strong> — new Manifests and refines get a “try again soon”
          and no credit is used. Letters, dailies and moments already made are not affected.
        </span>
      </label>
      {values.generationPaused && (
        <label className="field">
          <span className="field-label">
            Message to show <span className="muted">(optional)</span>
          </span>
          <textarea
            className="input textarea"
            name="generationPausedMessage"
            rows={2}
            maxLength={SWITCH_MESSAGE_MAX}
            value={values.generationPausedMessage}
            onChange={set('generationPausedMessage')}
            placeholder="Leave empty for the app’s own wording."
          />
          {errorFor('generationPausedMessage')}
        </label>
      )}
      {!values.generationPaused && (
        <input
          type="hidden"
          name="generationPausedMessage"
          value={values.generationPausedMessage}
        />
      )}

      <label className="field">
        <span className="field-label">Voice provider</span>
        <select
          className="input"
          name="ttsProvider"
          value={values.ttsProvider}
          onChange={set('ttsProvider')}
        >
          <option value="default">{TTS_PROVIDER_LABELS.default}</option>
          {TTS_PROVIDERS.map((provider) => (
            <option key={provider} value={provider}>
              {TTS_PROVIDER_LABELS[provider]}
            </option>
          ))}
        </select>
        <span className="field-hint">
          Used for new moments. A provider the backend has no key for is ignored.
        </span>
        {errorFor('ttsProvider')}
      </label>

      <label className="field">
        <span className="field-label">Your name</span>
        <input
          className="input"
          name="updatedBy"
          value={actor}
          onChange={(event) => setActor(event.target.value)}
          maxLength={ACTOR_MAX}
          autoComplete="name"
          required
        />
        <span className="field-hint">Kept in the change log below.</span>
        {errorFor('updatedBy')}
      </label>

      <div className="config-actions">
        <button type="submit" className="button button-primary" disabled={pending}>
          {pending ? 'Saving…' : 'Save switches'}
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
