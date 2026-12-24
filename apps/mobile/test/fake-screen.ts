/** A screen the spec moves in front and behind, as a stack does. */
export function fakeScreen() {
  let focused = true;
  const listeners = new Set<() => void>();
  const navigation = {
    isFocused: () => focused,
    addListener: (_event: string, listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const move = (next: boolean) => {
    focused = next;
    listeners.forEach((listener) => listener());
  };
  return { navigation, blur: () => move(false), focus: () => move(true) };
}

/**
 * The app's navigation as a stack of pages, for what is drawn above them all.
 * The newest is in front.
 */
export function fakePages(first: string) {
  let keys = [first];
  const listeners = new Set<() => void>();
  const container = {
    getRootState: () => ({
      index: 0,
      routes: [
        {
          key: "(app)",
          state: {
            index: keys.length - 1,
            routes: keys.map((key) => ({ key })),
          },
        },
      ],
    }),
    addListener: (_event: string, listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const move = (next: string[]) => {
    keys = next;
    listeners.forEach((listener) => listener());
  };
  return {
    container,
    push: (key: string) => move([...keys, key]),
    back: () => move(keys.slice(0, -1)),
    replace: (key: string) => move([...keys.slice(0, -1), key]),
  };
}
