/**
 * Form values as a client form sends them to a Server Function (strings and
 * booleans), read through the FormData-like `get` the lib parsers take.
 * Pure, so `node --test` can run it.
 */

export type FormValues = Record<string, string | boolean>;

/** `true` reads as a ticked checkbox (`'on'`); `false` and missing keys as absent. */
export function formLike(values: FormValues): { get(name: string): string | null } {
  return {
    get(name: string): string | null {
      const value = values[name];
      if (value === undefined || value === false) return null;
      return value === true ? 'on' : value;
    },
  };
}
