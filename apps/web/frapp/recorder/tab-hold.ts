/**
 * Which of a browser's tabs has the meeting recorder (#8011). A browser holds
 * one recording, and every tab of Frapp in it reads the same storage, so a
 * second tab that looked would find the first one's recording and take it for
 * one whose tab had died. One tab holds the recorder at a time, by a Web Lock,
 * which the browser lets go of whatever way that tab ends.
 *
 * It follows the member: the tab they come to asks for it, and the one that
 * has it gives it up unless it is in the middle of something (recording,
 * saving, sending). Then it goes over once that is done, or once the tab
 * closes.
 */
const NAME = "frapp.meeting-recorder";

export interface TabHold {
  /**
   * What this tab was doing may be over: gives the recorder up if another tab
   * asked for it meanwhile.
   */
  freed: () => void;
  stop: () => void;
}

/** Whether this browser can tell its tabs apart at all. */
export function canHoldTabs(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.locks?.request === "function" &&
    typeof BroadcastChannel === "function"
  );
}

export function holdRecorder({
  busy,
  onChange,
}: {
  /** This tab is in the middle of something it can't hand over. */
  busy: () => boolean;
  /** This tab has the recorder, or has it no more. */
  onChange: (held: boolean) => void;
}): TabHold {
  const channel = new BroadcastChannel(NAME);
  let release: (() => void) | null = null;
  let asking: AbortController | null = null;
  let owed = false;
  let over = false;

  const ask = () => {
    if (release || asking || over) return;
    const mine = new AbortController();
    asking = mine;
    void navigator.locks
      .request(NAME, { signal: mine.signal }, () => {
        asking = null;
        if (over) return undefined;
        return new Promise<void>((resolve) => {
          release = resolve;
          onChange(true);
        });
      })
      .catch(() => {
        // Stopped while it waited its turn.
        if (asking === mine) asking = null;
      });
  };
  const letGo = () => {
    const done = release;
    release = null;
    owed = false;
    if (!done) return;
    onChange(false);
    // A moment for the recorder here to be put away before the next opens it.
    setTimeout(done, 0);
  };
  const handOver = () => {
    if (!release) return;
    if (busy()) {
      owed = true;
      return;
    }
    letGo();
    // In line again, behind the tab that asked.
    ask();
  };
  const want = () => {
    if (document.visibilityState !== "visible") return;
    if (release) {
      // The member is back in the tab that has it: nobody waits for it now.
      owed = false;
      return;
    }
    ask();
    channel.postMessage("want");
  };

  channel.addEventListener("message", handOver);
  document.addEventListener("visibilitychange", want);
  window.addEventListener("focus", want);
  ask();
  want();

  return {
    freed: () => {
      if (owed) handOver();
    },
    stop: () => {
      over = true;
      channel.removeEventListener("message", handOver);
      document.removeEventListener("visibilitychange", want);
      window.removeEventListener("focus", want);
      channel.close();
      asking?.abort();
      letGo();
    },
  };
}
