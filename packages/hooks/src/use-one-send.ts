import { useEffect, useRef, useState } from "react";

/**
 * A short form's one send. A second press before the next draw does nothing
 * (a mutation's own `isPending` is a draw late). The dialog is `busy` with
 * `pending`, so it can't be cancelled meanwhile, but its page can be left:
 * `open` says whether the form is still up when the answer comes. One that is
 * gone must not close, or speak under, whatever has been opened since.
 */
export function useOneSend() {
  const sending = useRef(false);
  const open = useRef(true);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const send = async <Answer>(
    write: () => Promise<Answer>,
    on: {
      done: (answer: Answer, open: boolean) => void;
      failed: (error: unknown, open: boolean) => void;
    },
  ): Promise<void> => {
    if (sending.current) return;
    sending.current = true;
    setPending(true);
    let answer: Answer;
    try {
      answer = await write();
    } catch (error) {
      on.failed(error, open.current);
      return;
    } finally {
      sending.current = false;
      setPending(false);
    }
    on.done(answer, open.current);
  };

  return { pending, send };
}
