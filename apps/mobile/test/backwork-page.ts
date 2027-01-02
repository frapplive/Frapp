import type { PageAsks, PageReader, PageSays } from "@repo/redact/page-asks";
import type { BackworkReader } from "@/lib/backwork/reader";

/** What the page does with each ask; one left out is never answered. */
export type PageAnswers = {
  [K in keyof PageAsks]?: (
    ask: PageAsks[K]["ask"],
  ) => PageAsks[K]["answer"] | Promise<PageAsks[K]["answer"]>;
};

const base64 = (words: string) => Buffer.from(words).toString("base64");

/**
 * The hidden page a Backwork upload is read in, without a WebView: mounted
 * whenever the reader wants one, and answering what `answers` says. It keeps
 * the bytes it was sent, by file, and hands a covered PDF over in `parts`.
 */
export function standInPage(
  reader: BackworkReader,
  answers: PageAnswers,
  { parts = ["%PDF covered"] }: { parts?: string[] } = {},
) {
  const sent = new Map<string, string>();
  const asked: { what: string; ask: unknown }[] = [];
  const stopped: number[] = [];
  const dropped: string[] = [];
  const takenUp = new Map<number, () => void>();
  let mounted: number | null = null;
  const say = (said: PageSays) => reader.hear(JSON.stringify(said));

  const page: PageReader = {
    bytes: (file, part) =>
      void sent.set(
        file,
        (sent.get(file) ?? "") + Buffer.from(part, "base64").toString("latin1"),
      ),
    ask: (id, what, ask) => {
      asked.push({ what, ask });
      const on = mounted;
      void (async () => {
        try {
          const answer = await answers[what]?.(ask as never);
          if (answer === undefined) return;
          for (const part of what === "cover" ? parts : []) {
            if (on !== mounted) return;
            const taken = new Promise<void>((next) => takenUp.set(id, next));
            say({ type: "part", id, part: base64(part) });
            await taken;
          }
          if (on === mounted) say({ type: "answer", id, answer });
        } catch (error) {
          const { message, cantOpen = false } = error as Error & {
            cantOpen?: boolean;
          };
          say({ type: "failed", id, reason: message, cantOpen });
        }
      })();
    },
    more: (id) => takenUp.get(id)?.(),
    stop: (id) => void stopped.push(id),
    drop: (file) => {
      dropped.push(file);
      sent.delete(file);
    },
  };

  const mount = () => {
    const wanted = reader.getPage();
    if (wanted === mounted) return;
    mounted = wanted;
    sent.clear();
    if (wanted === null) return;
    reader.attach({
      injectJavaScript: (script) =>
        // The page runs it just so.
        new Function("window", script)({ frappReader: page }),
    });
    queueMicrotask(() => say({ type: "ready" }));
  };
  const unsubscribe = reader.subscribe(mount);
  return { sent, asked, stopped, dropped, unsubscribe };
}

/** What the page says of a file it can't open. */
export const cantOpen = (reason = "Invalid PDF structure") =>
  Object.assign(new Error(reason), { cantOpen: true });
