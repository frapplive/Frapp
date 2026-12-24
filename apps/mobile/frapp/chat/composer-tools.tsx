import { useEffect, useRef, useState } from "react";
import { type GestureResponderEvent, Text, View } from "react-native";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import {
  plusMediaRows,
  type ComposerModel,
} from "@repo/chat-core/composer-model";
import type { plusCreateRows } from "@repo/chat-core/plus-menu";
import type { CreateKind } from "@repo/hooks/create-drafts";
import { SCHEDULE_COPY } from "@repo/hooks/scheduled-message-times";
import { COMPOSER_WORDS, CREATE_CARD_WORDS } from "@repo/validation";
import { composerAnatomy as anatomy } from "../theme";
import { type Box, openBeside } from "../ui/beside";
import { DictationControl } from "../ui/dictation";
import {
  FieldPlus,
  Menu,
  type MenuEntry,
  useMenuOverKeyboard,
} from "../ui/menu";
import { SendButton } from "../ui/send-button";
import type { SymbolName } from "../ui/symbol";
import { toast } from "../ui/toast";
import { DICTATION_COPY } from "@/lib/dictation/dictation-words";
import type { ComposerAttach } from "./composer-attach";
import { GifPicker } from "./gif-picker";

/** Each form's row symbol, as web's `CREATE_ICONS`. */
const CREATE_SYMBOLS: Record<CreateKind, SymbolName> = {
  poll: "poll",
  event: "event",
  task: "task",
};

/**
 * The plus, and what it opens: a menu, or the GIF picker itself where a GIF
 * is all it holds (a thread's reply). With no GIF it could open (offline,
 * none set up), no plus. The model decides which.
 *
 * A hook of the composer's, not a component where the plus is drawn: the
 * plus moves between the box's rows as the keyboard goes, and what it opened
 * has to stay open.
 */
export function useComposerPlus({
  model,
  attach,
  forms,
  cardWaiting,
  onGif,
}: {
  model: ComposerModel;
  attach: ComposerAttach | null;
  /** The forms' rows, by the shared model. */
  forms: ReturnType<typeof plusCreateRows>;
  cardWaiting: ComposerCard | null;
  /** A GIF was picked, before it goes to the box. */
  onGif: () => void;
}) {
  const menu = useMenuOverKeyboard();
  const [pickingGif, setPickingGif] = useState(false);
  const gif = attach?.gif ?? null;
  const create = attach?.create ?? null;
  const media = plusMediaRows({
    model,
    cardWaiting,
    photoOff: attach?.photoOff,
    gifOff: gif?.off,
  });
  // A picker that closed because GIFs went away doesn't come back on its
  // own when they return.
  if ((!model.adds || !gif) && pickingGif) setPickingGif(false);
  // Nor does a menu whose plus went away (the send became held).
  if (model.plus !== "menu" && menu.at) menu.close();
  const pickPhotos = model.adds ? (attach?.pickPhotos ?? null) : null;
  const entries: MenuEntry[] =
    model.plus === "menu" && attach
      ? [
          ...(pickPhotos
            ? [
                {
                  label: COMPOSER_WORDS.photo,
                  icon: "photo" as const,
                  ...media.photo,
                  onSelect: () => {
                    pickPhotos();
                    probe.churn();
                  },
                },
              ]
            : []),
          ...(gif
            ? [
                {
                  label: COMPOSER_WORDS.gif,
                  icon: "gif" as const,
                  ...media.gif,
                  onSelect: () => setPickingGif(true),
                },
              ]
            : []),
          ...(model.adds ? forms : []).map(
            ({ kind, label, why }): MenuEntry => ({
              label,
              track: "composer: label",
              icon: CREATE_SYMBOLS[kind],
              detail:
                why ??
                (create?.drafts.has(kind)
                  ? CREATE_CARD_WORDS.draft
                  : undefined),
              disabled: why !== null,
              onSelect: () => create?.onOpen(kind),
            }),
          ),
        ]
      : [];
  const gifOnly = model.plus === "gif";
  const press = (event: GestureResponderEvent) => {
    if (gifOnly) {
      setPickingGif(true);
      return;
    }
    // Upward from the plus, once the keyboard is down (`useMenuOverKeyboard`).
    menu.open(event);
  };
  return {
    /** Opens the picker to change a waiting GIF, or `null` when it can't. */
    changeGif: gif && !media.gif.disabled ? () => setPickingGif(true) : null,
    button:
      model.plus !== null ? (
        <FieldPlus
          key="plus"
          button={menu.button}
          testID="composer-plus"
          label={gifOnly ? COMPOSER_WORDS.sendGif : COMPOSER_WORDS.add}
          open={gifOnly ? pickingGif : menu.at !== null}
          onPress={press}
        />
      ) : null,
    opened: (
      <>
        <ProbeChurn open={menu.at !== null} />
        <Menu
          at={menu.at}
          entries={entries}
          onClose={menu.close}
          side="above"
          label={COMPOSER_WORDS.add}
        />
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

/**
 * TEMPORARY, for one emulator run of #9010: 1,500 views stand while the menu is
 * open and leave a hundred a frame, and come back, for two seconds after Photo
 * is pressed. Says "Pick lost" once a pick has failed.
 */
const probe = { churn: () => undefined as void };
const PROBE_VIEWS = Array.from({ length: 1500 }, (_, index) => (
  <View
    key={index}
    collapsable={false}
    importantForAccessibility="no"
    style={{ position: "absolute", width: 1, height: 1 }}
  />
));
function ProbeChurn({ open }: { open: boolean }) {
  const [count, setCount] = useState(0);
  const [lost, setLost] = useState("");
  useEffect(() => {
    if (open) setCount(PROBE_VIEWS.length);
  }, [open]);
  useEffect(() => {
    probe.churn = () => {
      (globalThis as { probeAt?: number }).probeAt = Date.now();
      const until = Date.now() + 2000;
      const turn = () => {
        if (Date.now() >= until) return;
        setCount((before) =>
          before > 0 ? Math.max(0, before - 100) : PROBE_VIEWS.length,
        );
        requestAnimationFrame(turn);
      };
      turn();
    };
    (globalThis as { probeLost?: (why: string) => void }).probeLost = setLost;
  }, []);
  return (
    <View collapsable={false}>
      {lost ? <Text>{`Pick lost ${lost}`}</Text> : null}
      {PROBE_VIEWS.slice(0, count)}
    </View>
  );
}

/** Takes one photo into the box, which waits there like a picked one (#6503). */
export function CameraTool({
  onPress,
  off,
}: {
  onPress: () => void;
  /** Why it can't now, said when pressed. */
  off: string | null;
}) {
  return (
    <DictationControl
      testID="composer-camera"
      label={COMPOSER_WORDS.takePhoto}
      glyph={anatomy.glyph.camera}
      off={off}
      onPress={() => {
        if (off !== null) {
          toast({ line: off, track: "composer: camera off" });
          return;
        }
        onPress();
      }}
    />
  );
}

/** Starts dictation (#7628). */
export function MicTool({ onPress }: { onPress: () => void }) {
  return (
    <DictationControl
      testID="composer-mic"
      label={DICTATION_COPY.dictate}
      glyph={anatomy.glyph.mic}
      onPress={onPress}
    />
  );
}

/** Drops what dictation heard. */
export function CancelTool({ onPress }: { onPress: () => void }) {
  return (
    <DictationControl
      testID="composer-cancel"
      label={DICTATION_COPY.cancel}
      glyph={anatomy.glyph.stop}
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
