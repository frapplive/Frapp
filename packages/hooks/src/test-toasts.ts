import { tellWith } from "./use-failure-line";

type Said = { line: string };

/**
 * An app's toasts for a spec, over the real module: every toast goes to
 * `say`, an error toast with `tone: "error"` and its `retry` as given. The
 * toast's id is the number `say` returns, or 1. Taking one down
 * calls `down` with its id.
 *
 *     vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
 *       ...(await importOriginal<object>()),
 *       ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
 *     }));
 */
export function fakeToasts<Message extends Said>(
  say: (message: Message) => unknown,
  down: (id: number) => void = () => undefined,
) {
  const toast = (message: Said) => {
    const id = say(message as Message);
    return typeof id === "number" ? id : 1;
  };
  const errorToast = (message: Said) =>
    toast({ ...message, tone: "error" } as Said);
  return {
    toast,
    errorToast,
    dismissToast: (id: number) => {
      down(id);
      return true;
    },
    clearFailure: () => undefined,
    ...tellWith({ toast, errorToast }),
  };
}
