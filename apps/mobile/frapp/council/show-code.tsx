import type { ComponentProps } from "react";
import {
  COUNCIL_CHECK_IN_WORDS as WORDS,
  COUNCIL_SCREEN_LINES,
} from "@repo/hooks/council-check-in";
import {
  COUNCIL_EVENT_WORDS,
  type CouncilEventDetail,
} from "@repo/hooks/council-events";
import {
  councilCheckInIsGone,
  useCouncilScreen,
} from "@repo/hooks/use-council-check-in";
import type { useCouncilEventLinks } from "@repo/hooks/use-council-events";
import { drawQr } from "@repo/formatting/qr";
import { councilScreenKey } from "@repo/validation";
import { Button } from "@repo/ui/phone/button";
import { CodeLayer } from "../recruitment/code-full-screen";

/** The code's own square, white until it is read, so nothing moves. */
const COMING = {
  drawing: { side: 1, quiet: 0, path: "", mark: null },
  label: WORDS.screenLoading,
};

/**
 * An event's code over the whole phone (#9148), for people to scan off it. It
 * is the live one the big screen has, read by the slide link's key, and never
 * the picture's: a photo of that one works until check-in closes.
 */
export function ShowCode({
  event,
  links,
  onClose,
}: {
  event: CouncilEventDetail;
  links: ReturnType<typeof useCouncilEventLinks>;
  onClose: () => void;
}) {
  const read = useCouncilScreen(
    links.data ? councilScreenKey(links.data.screen) : null,
  );
  const { data: screen, state } = read;
  const people = screen?.people ?? event.people;

  let shown: Pick<
    ComponentProps<typeof CodeLayer>,
    "line" | "code" | "children"
  >;
  if (screen && state) {
    shown = {
      line: COUNCIL_SCREEN_LINES[state],
      code:
        state === "code" && screen.code
          ? {
              drawing: drawQr(screen.code.url, { mark: false }),
              label: WORDS.codeLabel,
            }
          : null,
    };
  } else if (councilCheckInIsGone(read.error)) {
    shown = { line: WORDS.screenGone, code: null };
  } else if (links.isError || read.isError) {
    shown = {
      line: WORDS.screenFailed,
      code: null,
      children: (
        <Button
          label={WORDS.tryAgain}
          track="council code: try again"
          pending={links.isFetching || read.isFetching}
          onPress={() => void (links.isError ? links : read).refetch()}
        />
      ),
    };
  } else {
    shown = { line: WORDS.scan, code: COMING };
  }
  return (
    <CodeLayer
      {...shown}
      name={event.name}
      foot={
        people > 0
          ? COUNCIL_EVENT_WORDS.hereCount(people.toLocaleString())
          : null
      }
      onClose={onClose}
    />
  );
}
