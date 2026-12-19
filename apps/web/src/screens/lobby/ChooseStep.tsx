import { useRef, useState, type FormEvent, type JSX } from 'react';
import { PRESET_LIST, describeBoard } from '../presets.js';
import { PRIMARY_BUTTON, SCREEN_HEADING, SECONDARY_BUTTON } from '../styles.js';
import { useFocusOnMount } from '../useFocusOnMount.js';

// M5-T07. Create a match or join one. Two forms on one screen, because a player does one or the other and
// neither should have to find a tab first. Each is a real form, so Enter works in the code field.

/** Props of `ChooseStep`. */
export interface ChooseStepProps {
  /** Called with the difficulty to create a race on. */
  readonly onCreate: (presetId: string) => void;
  /** Called with a match code, already trimmed and in capitals. */
  readonly onJoin: (code: string) => void;
  /** Called when the player leaves for the menu. */
  readonly onMenu: () => void;
  /** What to tell the player about the last attempt, if anything. */
  readonly notice: string | null;
}

const FIELD =
  'rounded-md border border-cell-hidden bg-surface px-3 py-2 text-base text-ink focus-visible:border-accent';

/**
 * The step where the player chooses between creating a match and joining one.
 *
 * @param props - The two actions, the way out and the last refusal.
 * @returns The step.
 * @example
 * ```tsx
 * <ChooseStep onCreate={create} onJoin={join} onMenu={toMenu} notice={null} />
 * ```
 */
export function ChooseStep({ onCreate, onJoin, onMenu, notice }: ChooseStepProps): JSX.Element {
  const heading = useFocusOnMount<HTMLHeadingElement>();
  const codeField = useRef<HTMLInputElement>(null);
  const [presetId, setPresetId] = useState('beginner');
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);

  const create = (event: FormEvent): void => {
    event.preventDefault();
    onCreate(presetId);
  };
  const join = (event: FormEvent): void => {
    event.preventDefault();
    const clean = code.trim().toUpperCase();
    if (clean === '') {
      setCodeError('Enter the code your friend shared.');
      codeField.current?.focus();
      return;
    }
    onJoin(clean);
  };
  const message = codeError ?? notice;

  return (
    <section aria-label="Race online" className="flex flex-col gap-5">
      <div>
        <h2 ref={heading} tabIndex={-1} className={SCREEN_HEADING}>
          Race online
        </h2>
        <p className="mt-1 max-w-prose text-ink-muted">
          Both of you play the same board, and the first to clear it wins. One of you creates a
          match and shares its code; the other joins with it.
        </p>
      </div>

      {message !== null && (
        <p
          role="alert"
          className="max-w-prose rounded-md border border-danger px-3 py-2 text-danger"
        >
          {message}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <form
          onSubmit={create}
          aria-labelledby="online-create"
          className="flex flex-col gap-3 rounded-lg border border-cell-hidden bg-raised p-4"
        >
          <h3 id="online-create" className="text-lg font-semibold">
            Create a match
          </h3>
          <label className="flex flex-col gap-1">
            <span className="text-sm text-ink-muted">Difficulty</span>
            <select
              className={FIELD}
              value={presetId}
              onChange={(event) => {
                setPresetId(event.target.value);
              }}
            >
              {PRESET_LIST.map(({ id, name, config }) => (
                <option key={id} value={id}>
                  {name}, {describeBoard(config)}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={PRIMARY_BUTTON}>
            Create match
          </button>
        </form>

        <form
          onSubmit={join}
          aria-labelledby="online-join"
          className="flex flex-col gap-3 rounded-lg border border-cell-hidden bg-raised p-4"
        >
          <h3 id="online-join" className="text-lg font-semibold">
            Join a match
          </h3>
          <label className="flex flex-col gap-1">
            <span className="text-sm text-ink-muted">Match code</span>
            <input
              ref={codeField}
              type="text"
              value={code}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={64}
              className={`${FIELD} font-mono tracking-widest`}
              onChange={(event) => {
                setCode(event.target.value);
                setCodeError(null);
              }}
            />
          </label>
          <button type="submit" className={PRIMARY_BUTTON}>
            Join match
          </button>
        </form>
      </div>

      <div>
        <button type="button" className={SECONDARY_BUTTON} onClick={onMenu}>
          Back to menu
        </button>
      </div>
    </section>
  );
}
