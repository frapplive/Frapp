"use client";

/**
 * Starting a chapter, the same on web and the phone: its color and logo, who
 * is starting it, and the chapter itself, made while the room it is put
 * together in gains a thing for each thing it now has. It starts from the
 * chapter picked on Find your chapter (`heldFoundingChoice`) and ends in the
 * app, at that chapter's own channel.
 *
 * Each app draws what this says and passes what only it has: how it switches
 * chapters, how it sends a picture, its share sheet, its clipboard. Which step
 * comes next, what is asked of the API and in what order, what is said when it
 * fails, what the house shows behind it and what is recorded are decided here.
 *
 * A subpath export (`@repo/hooks/use-found-flow`), like `./founding`.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onlineManager, useQueryClient } from "@tanstack/react-query";
import type { ActionFailure } from "@repo/chat-core/failed-send-notice";
import type { HouseView, HouseYou } from "@repo/house-scene/view";
import {
  CHANNELS_HOME_WORDS,
  COUNCIL_INVITE_WORDS,
  OFFLINE_COPY,
  resolveChapterMark,
  START_WORDS,
  toastLine,
  type ClientAnalyticsApp,
  type StartFunnelStepInput,
} from "@repo/validation";
import { CHANNEL_LIST_KEY } from "./channel-list-key";
import { DEFAULT_CHAPTER_ACCENT, type AccentSwatch } from "./chapter-identity";
import { failureLine } from "./error-copy";
import {
  foundChapterBody,
  foundingChoiceIsComplete,
  foundingMarkChapter,
  foundingShareText,
  heldFoundingChoice,
  holdFoundingChoice,
  isAlreadyOnFrapp,
  type FoundingChoice,
} from "./founding";
import { landingChannelId, type LandingChannel } from "./landing-channel";
import { useNeedsYouRead } from "./needs-you";
import {
  accentColorName,
  accentSwatchGroups,
} from "./settings-chapter-profile";
import {
  chapterOnTheStreet,
  roomBeingStarted,
  roomThatIsReady,
  yourFrame,
  type RoomSoFar,
} from "./start-house";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { channelsMade, useMadeRows, youMade } from "./use-made-rows";
import {
  accessibleChaptersQuery,
  useListChapters,
  useOnboardChapter,
} from "./use-chapters";
import { useChannels } from "./use-chat";
import {
  affiliationErrorCopy,
  useDecideChapterCouncil,
} from "./use-council-chapters";
import type { CopyState } from "./use-copy-state";
import { actionFailure } from "./use-failure-line";
import { useCreateChapterLink, useMyChapterLinkShare } from "./use-invites";
import { useNameStep } from "./use-name-step";
import {
  startFailureOf,
  useStartFunnel,
  useStartStepReached,
} from "./use-start-funnel";

/**
 * Where starting a chapter stands. `hang` is the room taking in the chapter
 * that was picked: its name goes up, and its pennant and plaque after it, with
 * nothing to press. One typed in by hand is on the wall already. `council` is
 * asked only where a council invited the chapter before it was here (#9071).
 */
export type FoundStep =
  "hang" | "color" | "name" | "setting-up" | "council" | "ready" | "share";

/** How many colors are offered. */
const DOTS = 8;
const SET_UP_FAILED = "found-flow: set up failed";

/** The steps recorded as they come up; the rest are recorded by a press. */
const REACHED: Partial<Record<FoundStep, Pick<StartFunnelStepInput, "step">>> =
  {
    color: { step: "choose-look" },
    council: { step: "join-council" },
  };

/** What only an app can do. */
export type FoundCalls = {
  /**
   * Makes the new chapter this session's own. False: it exists, and the app's
   * gate opens it from here.
   */
  selectChapter: (chapterId: string) => Promise<boolean>;
  /** Asked before the chapter they are in is left: may it be? */
  mayLeave?: () => Promise<boolean>;
  /** A join link's address. Throws where this build can't make one. */
  joinUrl: (token: string) => string;
  /**
   * The device's own share sheet. False: it was closed with nothing sent.
   * Throws when it couldn't open.
   */
  share: (text: string) => Promise<boolean>;
};

/** Where it goes when it is done, or can't go on. */
export type FoundGo = {
  /** Back to Find your chapter, which this follows. */
  toFind: () => void;
  /**
   * Into the app. Web opens the chapter's channel, once it is known; the phone
   * opens on Chat home.
   */
  intoApp: (channelId: string | null) => void;
};

/** Its waits, in ms (`timing` in `@repo/theme/tokens`). */
export type FoundWaits = {
  /** `chapterHangs` */
  hang: number;
  /** `setUpBeat` */
  beat: number;
  /** `setUpLongest` */
  longest: number;
  /** `copiedThenIn` */
  copied: number;
};

/** The council that invited the chapter, asked about once it is made. */
type Inviting = { linkId: string; name: string; recruits: boolean };

/** A picture kept on the device until there is a chapter to send it to. */
type Held = { send: () => Promise<void> };

export type FoundFlow = ReturnType<typeof useFoundFlow>;

/** Where opening this page leads: into it, or on to where they belong. */
export type FoundingStart =
  | { to: "flow"; start: FoundingChoice }
  /** Nothing is picked: Find your chapter asks. */
  | { to: "find" }
  /** They have a chapter, so there is none to start. */
  | { to: "app" }
  /** Not known yet. */
  | { to: null };

/**
 * Who this page is for: someone with a chapter picked, and none yet. What was
 * picked is kept only while the page is, so a page opened again after the
 * chapter is made (a reload, Back from the app, a second tab) finds nothing
 * picked, and asks whether there is a chapter before it sends anyone to look
 * for one. Settled once: making the chapter changes the answer under them.
 */
export function useFoundingStart(
  /** Null while it isn't known who is here. */
  signedIn: boolean | null,
): FoundingStart {
  const [settled, setSettled] = useState<FoundingStart>(() => {
    const start = heldFoundingChoice();
    return start && foundingChoiceIsComplete(start)
      ? { to: "flow", start }
      : { to: null };
  });
  const open = settled.to === null;
  const chapters = useListChapters({ enabled: open && signedIn === true });
  if (!open || signedIn === null) return settled;
  // An answer from before the chapter was made is asked again first.
  if (signedIn && (chapters.isPending || chapters.isFetching)) return settled;
  const theirs = signedIn && Array.isArray(chapters.data) ? chapters.data : [];
  const next: FoundingStart = { to: theirs.length > 0 ? "app" : "find" };
  setSettled(next);
  return next;
}

export function useFoundFlow({
  app,
  records,
  offline,
  start,
  still,
  waits,
  photo,
  logo,
  calls,
  copying,
  say,
  go,
}: {
  app: ClientAnalyticsApp;
  /** Signed in, and on nobody's test bench. */
  records: boolean;
  offline: boolean;
  /** What was picked on Find your chapter. */
  start: FoundingChoice;
  /** Less motion was asked for: the room has everything up at once. */
  still: boolean;
  waits: FoundWaits;
  photo: Held & { print: string | null };
  logo: Held;
  calls: FoundCalls;
  /** The app's clipboard (`useCopying`), which records each copy. */
  copying: CopyState;
  /** Says a failure in a toast, recorded under `track`. */
  say: (line: string, track: string) => void;
  go: FoundGo;
}) {
  const record = useStartFunnel({ app, enabled: records });
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const onboard = useOnboardChapter();
  const activeChapterId = useActiveChapterId();
  const named = useNameStep();

  const [step, setStep] = useState<FoundStep>(
    still || start.directoryId === null ? "color" : "hang",
  );
  const [accent, setAccent] = useState(start.identity.colorAccent);
  // From here on it is on Frapp, whether or not this session is in it yet.
  const [madeId, setMadeId] = useState<string | null>(null);
  const [failed, setFailed] = useState<ActionFailure | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  // The link is out: there is no unsent invitation to go back to.
  const [out, setOut] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [inviting, setInviting] = useState<Inviting | null>(null);
  // The flag of the council it said yes to.
  const [council, setCouncil] = useState<string | null>(null);
  const { mutateAsync: decide } = useDecideChapterCouncil();
  const making = useRef(false);
  const tried = useRef(false);
  const looked = useRef(false);

  const choice = useMemo<FoundingChoice>(
    () => ({ ...start, identity: { ...start.identity, colorAccent: accent } }),
    [start, accent],
  );
  const [dots] = useState(() => dotsFor(start));
  const name = start.identity.name.trim();

  const open = madeId !== null && activeChapterId === madeId;
  const channels = useChannels({ enabled: open });
  const link = useFoundingLink(open, calls.joinUrl);
  const waiting = useNeedsYouRead({ enabled: open });

  useStartStepReached(record, REACHED[step] ?? null);

  const goOn = useCallback(
    () => setStep((now) => (now === "hang" ? "color" : now)),
    [],
  );
  useEffect(() => {
    if (step !== "hang") return;
    const timer = setTimeout(goOn, waits.hang);
    return () => clearTimeout(timer);
  }, [step, goOn, waits.hang]);

  // What it has, in the order it is said.
  const { rows, ticked } = useMadeRows({
    things: [
      youMade(named.shown, START_WORDS.president, madeId !== null),
      channelsMade(open, channels),
      {
        key: "link" as const,
        words: START_WORDS.inviteLink,
        // The last thing said, so what is asked next is known with it.
        known: link.state !== "waiting" && !waiting.isPending,
        has: link.state === "ready",
      },
    ],
    up: step === "setting-up",
    made: madeId !== null,
    waits,
    done: () => {
      if (step !== "setting-up") return;
      const invite = waiting.data?.council_invites?.[0];
      if (invite) {
        setInviting({
          linkId: invite.link_id,
          name: invite.council_name,
          recruits: invite.recruits,
        });
      }
      setStep(invite ? "council" : "ready");
    },
  });

  const enter = () =>
    go.intoApp(
      landingChannelId((channels.data ?? []) as readonly LandingChannel[]),
    );
  const enterRef = useRef(enter);
  useEffect(() => {
    enterRef.current = enter;
  });
  // A browser can leave a page that has nothing to press.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => enterRef.current(), waits.copied);
    return () => clearTimeout(timer);
  }, [leaving, waits.copied]);

  // The spaces they were in when they came: a council's officer can be here to
  // set up their own chapter.
  const [before] = useState(
    () =>
      new Set(
        queryClient
          .getQueryData(accessibleChaptersQuery(client).queryKey)
          ?.map(({ chapter_id }) => chapter_id),
      ),
  );

  /**
   * Whether they got a chapter while this page was open, in another tab or on
   * another phone: that one is theirs, and this would be a second. Asked once:
   * a browser asks again only when the connection is back, and until then the
   * founder would be on a step with nothing to press.
   */
  async function hasOneNow() {
    try {
      const chapters = await queryClient.fetchQuery({
        ...accessibleChaptersQuery(client),
        staleTime: 0,
        retry: false,
      });
      return chapters.some(({ chapter_id }) => !before.has(chapter_id));
    } catch {
      // Whatever is wrong, making the chapter says it.
      return false;
    }
  }

  /**
   * The name first, so its founder is a person in it from the moment it
   * exists; then the chapter; then everything that acts on the chapter this
   * session is in. What doesn't happen is said on the name step, where one
   * press does the rest of it.
   */
  async function setUp() {
    if (making.current) return;
    making.current = true;
    setFailed(null);
    try {
      // Answered once: a try again goes on from there.
      const asks = tried.current ? undefined : calls.mayLeave;
      if (asks && !(await asks())) return;
      record({ step: "open-chapter", outcome: "reached" });
      // Nothing can be sent, so they are told so where they are.
      if (!onlineManager.isOnline()) {
        record({ step: "open-chapter", outcome: "failed", reason: "offline" });
        say(toastLine(START_WORDS.setUpFailed, OFFLINE_COPY), SET_UP_FAILED);
        return;
      }
      setStep("setting-up");
      let cause: unknown;
      // After a try that failed, the chapter may be this very one: the API says
      // so, and it goes on from there.
      const [saved, hasOne] = await Promise.all([
        named.save((caught) => {
          cause = caught;
        }),
        tried.current ? false : hasOneNow(),
      ]);
      if (hasOne) {
        holdFoundingChoice(null);
        go.intoApp(null);
        return;
      }
      if (!saved) {
        // The name step says why, under its own name.
        recordFailed(cause);
        setStep("name");
        return;
      }
      tried.current = true;
      let id: string | null;
      try {
        id = idOf(await onboard.mutateAsync(foundChapterBody(choice)));
      } catch (caught) {
        refused(caught);
        return;
      }
      record({ step: "open-chapter", outcome: "finished" });
      // The next visit to Find starts clean.
      holdFoundingChoice(null);
      setMadeId(id);
      // The channel list is keyed without the chapter: one read before it
      // existed would stand in for its own. Dropped before the chapter opens,
      // because the phone is in it, and reading, before this hears that it is.
      queryClient.removeQueries({ queryKey: CHANNEL_LIST_KEY });
      const mine =
        id !== null && (await calls.selectChapter(id).catch(() => false));
      if (!mine) {
        go.intoApp(null);
        return;
      }
      // Each says so itself when it fails; neither keeps anyone waiting.
      void logo.send();
      void photo.send();
      // They left while it was being made, and it is theirs all the same.
      if (!here.current) go.intoApp(null);
    } finally {
      making.current = false;
    }
  }

  function recordFailed(cause: unknown) {
    // `offline` is from the press, and the connection may have gone since.
    const lost = offline || !onlineManager.isOnline();
    record({
      step: "open-chapter",
      outcome: "failed",
      reason: startFailureOf(cause, lost),
    });
  }

  function refused(caught: unknown) {
    recordFailed(caught);
    if (isAlreadyOnFrapp(caught)) {
      // Someone else started it meanwhile: on Find, its row now says so.
      holdFoundingChoice(null);
      say(START_WORDS.justOpened, "found-flow: already on Frapp");
      if (here.current) go.toFind();
      return;
    }
    setStep("name");
    setFailed(
      actionFailure(caught, failureLine(caught, START_WORDS.setUpFailed)),
    );
  }

  /**
   * Joining the council that invited it. The flag goes up with the press, and
   * comes down again if it didn't save: the invite is in Needs you then, as it
   * is for "Not now".
   */
  async function join() {
    if (!inviting) return;
    setCouncil(inviting.name);
    setStep("ready");
    try {
      await decide({ linkId: inviting.linkId, status: "accepted" });
      record({ step: "join-council", outcome: "finished" });
    } catch (caught) {
      record({
        step: "join-council",
        outcome: "failed",
        reason: startFailureOf(caught, offline || !onlineManager.isOnline()),
      });
      setCouncil(null);
      say(
        affiliationErrorCopy(caught, CHANNELS_HOME_WORDS.failed),
        "found-flow: join council failed",
      );
    }
  }
  const notNow = () => setStep("ready");

  async function share() {
    if (!link.url || sharing) return;
    setLeaving(false);
    setShareFailed(false);
    setSharing(true);
    try {
      if (await calls.share(foundingShareText(message, link.url))) {
        enterRef.current();
      }
    } catch {
      setShareFailed(true);
    }
    setSharing(false);
  }

  async function copy() {
    const { url } = link;
    if (!url || !(await copying.copy(url, () => url, "Copy chapter link"))) {
      return;
    }
    setShareFailed(false);
    setOut(true);
    setLeaving(true);
  }

  const message = typed ?? START_WORDS.shareMessage(name);
  const you = yourFrame({
    ...named.name,
    photo: photo.print ?? named.photo,
  });
  const room: RoomSoFar =
    step === "hang"
      ? { name }
      : {
          accent,
          name,
          school:
            start.identity.schoolShort.trim() || start.identity.university,
          designation: start.identity.designation,
          foundedYear: Number(start.identity.foundedYear) || null,
        };

  // What a toast says for as long as it is so. Only sharing waits for the link.
  const saying = ((): { failure: ActionFailure | null; track: string } => {
    if (step !== "share") {
      return { failure: failed, track: SET_UP_FAILED };
    }
    if (link.state === "failed") {
      return {
        failure: { line: START_WORDS.linkFailed, retry: link.again !== null },
        track: "found-flow: link failed",
      };
    }
    return {
      failure: shareFailed
        ? { line: START_WORDS.shareFailed, retry: false }
        : null,
      track: "found-flow: share failed",
    };
  })();

  return {
    step,
    /** The chapter, by its organization's name, which is what its room says. */
    name,
    accent,
    /** The room as it stands. The name step draws its own frame in it. */
    house: { ...houseAt(step, room, you, ticked), council },
    roomWith: (withYou: HouseYou): HouseView =>
      roomBeingStarted(room, { coloured: true, you: withYou }),
    /** A tap while the room takes the chapter in. */
    goOn,
    dots,
    pick: setAccent,
    toName: () => {
      if (!looked.current) record({ step: "choose-look", outcome: "finished" });
      looked.current = true;
      setStep("name");
    },
    /**
     * Who is starting it. Once the name is saved it is theirs, so where the
     * chapter then couldn't be made there is only the button left to press.
     */
    named: named.locked ? { ...named, asks: false } : named,
    setUp: () => void setUp(),
    rows,
    /** The one question, for a chapter a council invited. */
    council: inviting && {
      title: COUNCIL_INVITE_WORDS.title(inviting.name),
      sees: COUNCIL_INVITE_WORDS.sees(inviting.recruits),
      join: () => void join(),
      notNow,
    },
    invite: () => {
      setShareFailed(false);
      setStep("share");
    },
    /** Into the app. */
    enter,
    /** Its own house, which is the picture on its link's card. */
    outside: chapterOnTheStreet(
      { accent, name },
      resolveChapterMark(foundingMarkChapter(choice)).text,
    ),
    /** The founder, by first name, as the link's card says who it is from. */
    from: named.name.first.trim(),
    message,
    typeMessage: (next: string) => {
      setLeaving(false);
      setTyped(next);
    },
    /** Whether there is a link to send yet. */
    hasLink: link.url !== null,
    share: () => void share(),
    sharing,
    copy: () => void copy(),
    /** What Copy link says about its last press, or null. */
    copied: link.url ? copying.shownFor(link.url) : null,
    /** What a toast says, with Try again where that can help, and its name. */
    failure: saying.failure,
    failureTrack: saying.track,
    tryAgain: () => {
      if (failed) void setUp();
      else link.again?.();
    },
    /**
     * One step back, or null while the chapter is being made: it may exist a
     * moment later, and there is no going back from that but into it.
     */
    back: ((): (() => void) | null => {
      switch (step) {
        case "hang":
        case "color":
          return go.toFind;
        case "name":
          return () => {
            setFailed(null);
            setStep("color");
          };
        case "setting-up":
          return null;
        case "council":
          return notNow;
        case "ready":
          return enter;
        case "share":
          return out ? enter : () => setStep("ready");
      }
    })(),
  };
}

function houseAt(
  step: FoundStep,
  room: RoomSoFar,
  you: HouseYou,
  ticked: number,
): HouseView {
  switch (step) {
    case "hang":
      return roomBeingStarted(room);
    case "color":
      return roomBeingStarted(room, { coloured: true });
    case "name":
      return roomBeingStarted(room, { coloured: true, you });
    case "setting-up":
    case "council":
      return roomBeingStarted(room, { coloured: true, you, has: ticked });
    case "ready":
    case "share":
      return roomThatIsReady(room, you);
  }
}

/**
 * The colors to pick from: the organization's own first, then the common ones.
 * The one it starts on is always among them. A chapter with no color of its own
 * starts on Frapp's gold, which stands in the common gold's place: side by side
 * the two look like one color offered twice.
 */
function dotsFor({ identity, matchedOrgName }: FoundingChoice): AccentSwatch[] {
  const org = matchedOrgName ?? identity.name;
  const { organization, more } = accentSwatchGroups(org);
  const all = [...organization, ...more];
  const start = identity.colorAccent;
  if (!all.some(({ hex }) => hex.toLowerCase() === start.toLowerCase())) {
    const gold =
      start === DEFAULT_CHAPTER_ACCENT
        ? all.findIndex(({ name }) => name === "Gold")
        : -1;
    if (gold >= 0) all[gold] = { name: "Gold", hex: start };
    else all.unshift({ name: accentColorName(start, org), hex: start });
  }
  return all.slice(0, DOTS);
}

/** The id `POST /v1/chapters/onboard` answers with. */
function idOf(made: unknown): string | null {
  const id = (made as { id?: unknown } | null | undefined)?.id;
  return typeof id === "string" && id !== "" ? id : null;
}

/**
 * The founder's own copy of the chapter's link. A new chapter has none, and
 * only an officer makes one, which its founder is: the first empty answer
 * makes it. A failure of either can be tried again.
 */
function useFoundingLink(
  enabled: boolean,
  joinUrl: (token: string) => string,
): {
  url: string | null;
  state: "ready" | "waiting" | "failed";
  /** Asks again, or null where asking again would answer the same. */
  again: (() => void) | null;
} {
  const mine = useMyChapterLinkShare({ enabled });
  const { mutate, isError, isPending, isSuccess } = useCreateChapterLink();
  const asked = useRef(false);
  const none = enabled && mine.isSuccess && mine.data === null;
  useEffect(() => {
    if (!none || asked.current) return;
    asked.current = true;
    mutate(undefined);
  }, [none, mutate]);

  const token = mine.data?.token ?? null;
  // An address this build can't make reads as failed, never a crash.
  const url = useMemo(() => {
    if (!token) return null;
    try {
      return joinUrl(token);
    } catch {
      return null;
    }
  }, [token, joinUrl]);
  if (url) return { url, state: "ready", again: null };
  if (token) return { url: null, state: "failed", again: null };
  const lost = mine.isError || isError || (isSuccess && none);
  return {
    url: null,
    state: lost && !mine.isFetching && !isPending ? "failed" : "waiting",
    again: () => {
      if (isError) mutate(undefined);
      else void mine.refetch();
    },
  };
}
