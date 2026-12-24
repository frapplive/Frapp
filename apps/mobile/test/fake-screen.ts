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
