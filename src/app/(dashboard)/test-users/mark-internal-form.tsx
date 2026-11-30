'use client';

import { useActionState } from 'react';

import { markInternalAction, type MarkInternalState } from './actions';

const initial: MarkInternalState = { status: 'idle', message: null };

/** Adds an account to internal_accounts through the backend (#62). Changes no other data. */
export function MarkInternalForm({ defaultActor = null }: { defaultActor?: string | null }) {
  const [state, action, pending] = useActionState(markInternalAction, initial);
  return (
    <form action={action} className="config-form">
      <div className="config-row">
        <label className="field field-grow">
          <span className="field-label">User id</span>
          <input
            className="input mono"
            name="userId"
            placeholder="Copy it from the user’s page"
            autoComplete="off"
            spellCheck={false}
            required
          />
        </label>
        <label className="field field-grow">
          <span className="field-label">
            Note <span className="muted">(optional)</span>
          </span>
          <input
            className="input"
            name="note"
            maxLength={200}
            placeholder="e.g. App Review demo account"
          />
        </label>
        <label className="field">
          <span className="field-label">Your name</span>
          <input
            className="input"
            name="actor"
            maxLength={100}
            autoComplete="name"
            defaultValue={defaultActor ?? ''}
            readOnly={Boolean(defaultActor)}
            required
          />
        </label>
      </div>
      <div className="config-actions">
        <button type="submit" className="button button-ghost" disabled={pending}>
          {pending ? 'Saving…' : 'Mark as internal'}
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
