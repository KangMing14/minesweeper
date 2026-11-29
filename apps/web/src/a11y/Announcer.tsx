import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

// M3-T08. One polite live region for the whole app, outside the screens, so a message survives the screen
// that sent it (the play screen is gone the moment a game ends). A screen reader only reports changes to a
// region that is already in the page, so the region is rendered from the first paint, empty.
//
// Messages that arrive in the same tick are spoken together, in the order they came (M3-T15). One engine
// command can have two events (the winning reveal opens cells and then wins; a chord opens cells and then
// hits a mine), and React batches the two updates into one render, so a region that kept only the last
// message would drop the first. Joining them needs no timer and no queue: nothing is delayed, nothing can pile
// up behind a fast typist, and the text that is spoken is the text that is in the region.

/** Sends a message to the live region. The default does nothing, so a component can be tested alone. */
export const AnnouncerContext = createContext<(text: string) => void>(() => {});

/**
 * The function that speaks a message through the app's live region.
 *
 * @returns `announce(text)`. A no-op outside an `AnnouncerProvider`.
 * @example
 * const announce = useAnnounce();
 * announce('Flag placed at row 1, column 1.');
 */
export function useAnnounce(): (text: string) => void {
  return useContext(AnnouncerContext);
}

interface Message {
  readonly id: number;
  readonly text: string;
}

/**
 * Renders its children and the live region, and lets any child speak through `useAnnounce`.
 *
 * A message is a keyed child of the region: the same text twice is a new element, and a new element is
 * what makes a screen reader say it again. Messages sent in the same tick (the events of one command) are
 * one message, joined with a space in the order they were sent; a message identical to the one just before
 * it in the same tick is dropped, which is what React StrictMode's double effect would otherwise say twice.
 *
 * @param props - The children.
 * @returns The provider and the hidden region.
 * @example
 * <AnnouncerProvider><App /></AnnouncerProvider>
 */
export function AnnouncerProvider({ children }: { readonly children: ReactNode }): ReactNode {
  const [message, setMessage] = useState<Message>({ id: 0, text: '' });
  // What has been said since the last commit. React renders after the tick, so every `announce` of one tick
  // sees the messages of that tick before it; the layout effect empties the list once they are in the page.
  const batch = useRef<string[]>([]);
  const announce = useCallback((text: string): void => {
    if (batch.current.at(-1) !== text) batch.current.push(text);
    const joined = batch.current.join(' ');
    setMessage((previous) => ({ id: previous.id + 1, text: joined }));
  }, []);
  useLayoutEffect(() => {
    batch.current = [];
  }, [message]);
  return (
    <AnnouncerContext.Provider value={announce}>
      {children}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {message.text === '' ? null : <span key={message.id}>{message.text}</span>}
      </div>
    </AnnouncerContext.Provider>
  );
}
