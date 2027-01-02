import { useRef, useState } from "react";
import { View } from "react-native";
import {
  type ComposerCard,
  composerCardThing,
} from "@repo/chat-core/composer-card";
import {
  plusMediaRows,
  type ComposerModel,
} from "@repo/chat-core/composer-model";
import type { plusCreatePills } from "@repo/chat-core/plus-menu";
import { SCHEDULE_COPY } from "@repo/hooks/scheduled-message-times";
import { COMPOSER_CARD_WORDS, COMPOSER_WORDS } from "@repo/validation";
import { composerAnatomy as anatomy } from "@repo/theme/phone";
import { type Box, openBeside } from "@repo/ui/phone/popover";
import { Round } from "@repo/ui/phone/bar-middle";
import { DictationMic } from "../ui/dictation";
import { FieldPlus } from "../ui/field-plus";
import { SendButton } from "@repo/ui/phone/send-button";
import { DICTATION_COPY } from "@/lib/dictation/dictation-words";
import type { ComposerAttach } from "./composer-attach";
import {
  ComposerLibraryCard,
  type PanelChip,
  useComposerPanel,
} from "./composer-panel";
import { ComposerPills } from "./composer-pills";
import { GifPicker } from "./gif-picker";

/**
 * The plus, and what it opens: the photo library where the keyboard was,
 * with what it offers to make in pills over the bar (#9544), or the GIF
 * picker itself where a GIF is all it holds (a thread's reply with no
 * photos). With nothing it could open, no plus. The model decides which.
 *
 * Open, the plus is an X. While a card waits in the bar it is grey, and a
 * press says to send the card first: one card a message, never with photos.
 *
 * A hook of the composer's, not a component where the plus is drawn: the
 * plus goes while a send is held, and the GIF picker it opened has to stay
 * open.
 */
export function useComposerPlus({
  model,
  attach,
  pills,
  replying,
  cardWaiting,
  onGif,
}: {
  model: ComposerModel;
  attach: ComposerAttach | null;
  /** What it offers to make here and now (`plusCreatePills`). */
  pills: ReturnType<typeof plusCreatePills>;
  /** A reply is waiting, which takes the GIFs off the library with the pills. */
  replying: boolean;
  cardWaiting: ComposerCard | null;
  /** A GIF was picked, before it goes to the box. */
  onGif: () => void;
}) {
  const [pickingGif, setPickingGif] = useState(false);
  const gif = attach?.gif ?? null;
  const create = attach?.create ?? null;
  const library = attach?.library ?? null;
  const opens = model.plus === "menu" && library !== null;
  const sendFirst = cardWaiting
    ? COMPOSER_CARD_WORDS.sendFirst(composerCardThing(cardWaiting))
    : null;
  const panel = useComposerPanel(library, opens && !sendFirst);
  const media = plusMediaRows({
    model,
    cardWaiting,
    photoOff: attach?.photoOff,
    gifOff: gif?.off,
  });
  // A picker that closed because GIFs went away doesn't come back on its
  // own when they return.
  if ((!model.adds || !gif) && pickingGif) setPickingGif(false);
  const out = panel.stage !== "closed";
  const photo = (onPress: (() => void) | null | undefined): PanelChip | null =>
    onPress
      ? {
          onPress,
          unmet: media.photo.disabled ? (media.photo.detail ?? null) : null,
        }
      : null;
  const gifOnly = model.plus === "gif";
  return {
    /** Opens the picker to change a waiting GIF, or `null` when it can't. */
    changeGif: gif && !media.gif.disabled ? () => setPickingGif(true) : null,
    /** The library, for what closes it: Send, and the field taking focus. */
    panel,
    button: gifOnly ? (
      <FieldPlus
        key="plus"
        testID="composer-plus"
        label={COMPOSER_WORDS.sendGif}
        track="composer: send a gif"
        open={pickingGif}
        onPress={() => setPickingGif(true)}
      />
    ) : opens ? (
      <FieldPlus
        key="plus"
        testID="composer-plus"
        label={COMPOSER_WORDS.add}
        track="composer: plus"
        open={out}
        closes
        unmet={sendFirst}
        onPress={() => (out ? panel.close() : panel.open())}
      />
    ) : null,
    pills:
      out && create && pills.length > 0 ? (
        <ComposerPills
          pills={pills}
          drafts={create.drafts}
          onOpen={(kind) => {
            panel.close();
            create.onOpen(kind);
          }}
        />
      ) : null,
    opened: (
      <>
        {library ? (
          <ComposerLibraryCard
            panel={panel}
            library={library}
            // One photo into the box, which waits there like a picked one
            // (#6503). The library stays out behind the camera.
            camera={photo(attach?.takePhoto)}
            gif={
              gif && model.addsCards && !replying
                ? {
                    unmet: gif.off,
                    onPress: () => {
                      panel.close();
                      setPickingGif(true);
                    },
                  }
                : null
            }
            photos={panel.inline ? null : photo(attach?.pickPhotos)}
          />
        ) : null}
        {gif ? (
          <GifPicker
            open={pickingGif}
            onClose={() => setPickingGif(false)}
            provider={gif.provider}
            onPick={(picked) => {
              onGif();
              gif.send(picked);
            }}
          />
        ) : null}
      </>
    ),
  };
}

/** Starts dictation (#7628). */
export function MicTool({ onPress }: { onPress: () => void }) {
  return <DictationMic testID="composer-mic" onPress={onPress} />;
}

/** Drops what dictation heard. */
export function CancelTool({ onPress }: { onPress: () => void }) {
  return (
    <Round
      testID="composer-cancel"
      label={DICTATION_COPY.cancel}
      symbol={anatomy.glyph.stop}
      onPress={onPress}
    />
  );
}

/** Send, as the model says it stands. Held, it offers Send later. */
export function SendTool({
  send,
  onPress,
  onHold,
}: {
  send: ComposerModel["send"];
  onPress: () => void;
  /** Held: where Send stands, for the times to open beside it. */
  onHold: ((at: Box) => void) | null;
}) {
  const box = useRef<View>(null);
  return (
    <View ref={box} collapsable={false} testID="composer-send">
      <SendButton
        track="composer: send label"
        label={send.label}
        ready={send.state === "ready"}
        why={send.why}
        glyph={send.glyph}
        inert={send.press === "wait"}
        onPress={onPress}
        onLongPress={onHold ? () => openBeside(box.current, onHold) : undefined}
        longPressLabel={onHold ? SCHEDULE_COPY.sendLater : undefined}
      />
    </View>
  );
}
