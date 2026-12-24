"use client";

/**
 * Starting a council, the same on web and the phone: the school first, proved
 * by an email there, then which of its councils this is, who is starting it,
 * and the council itself, made while its room fills up behind it. It ends
 * waiting on the Frapp team, and goes into the council from there
 * (`school-layer.md` § 5.3).
 *
 * A school has one council of each known type, so one it has already isn't
 * offered: its row asks to join it.
 *
 * Each app draws what this says and passes what only it has: how it switches
 * spaces, its toast, where it goes next. Which step comes next, what is asked
 * of the API, what is said when it fails, what the house shows and what is
 * recorded are decided here.
 *
 * A subpath export (`@repo/hooks/use-council-flow`), like `./use-found-flow`.
 */

import { useEffect, useRef, useState } from "react";
import { onlineManager, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ActionFailure } from "@repo/chat-core/failed-send-notice";
import type { HouseView } from "@repo/house-scene/view";
import {
  COUNCIL_CUSTOM_TITLE_KEY,
  COUNCIL_NAME_MAX,
  COUNCIL_PROFILES,
  COUNCIL_TYPES,
  COUNCIL_TYPE_TAKEN_CODE,
  defaultCouncilName,
  ERROR_CARD_WORDS,
  isPlainSchoolEmail,
  OFFLINE_COPY,
  pickableCouncilTitles,
  SCHOOL_CODE_LENGTH,
  SCHOOL_CODE_RESEND_SECONDS,
  START_WORDS,
  toastLine,
  type ClientAnalyticsApp,
  type CouncilType,
} from "@repo/validation";
import { codeOf } from "@repo/api-sdk";
import { CHANNEL_LIST_KEY } from "./channel-list-key";
import { useEmailCodeForm } from "./email-code-form";
import { errorCopy, failureLine } from "./error-copy";
import { foundingChannelNames } from "./founding";
import { councilRoom } from "./start-house";
import { useChannels } from "./use-chat";
import {
  councilStepErrorCopy,
  useAskToJoinCouncil,
  useCreateCouncil,
  useSchoolCouncils,
  type SchoolCouncil,
} from "./use-councils";
import { useDebouncedValue } from "./use-debounced-value";
import { actionFailure } from "./use-failure-line";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { useNameStep } from "./use-name-step";
import {
  schoolsForDomainQuery,
  useConfirmSchoolVerification,
  useMySchools,
  useProveSchoolBySignIn,
  useStartSchoolVerification,
  type MySchool,
  type SchoolSummary,
} from "./use-schools";
import {
  startFailureOf,
  useStartFunnel,
  useStartStepReached,
} from "./use-start-funnel";
import { useTypedSchool, type FoundSchool } from "./use-typed-school";

export type CouncilStep =
  /** Whether a school is proved already isn't known yet. */
  | "opening"
  | "email"
  /** An address several campuses share, or several schools of theirs. */
  | "campus"
  /** An address no school is known by: which one it is. */
  | "school"
  | "code"
  | "councils"
  /** A council of no known type is named by whoever starts it. */
  | "council-name"
  | "you"
  | "starting"
  | "waiting";

/** One thing the new council gets, said while it is being made. */
export type CouncilRow = {
  key: "you" | "channels";
  words: string;
  /** The truth about it: `missed` is a read that failed. */
  state: "doing" | "done" | "missed";
  /** The whole of it for a screen reader, which can't see the mark. */
  spoken: string;
};

export type CouncilCalls = {
  /** Makes a council this session's own space. False: it couldn't. */
  selectChapter: (councilId: string) => Promise<boolean>;
  /** Asked before the space they are in is left: may it be? */
  mayLeave?: () => Promise<boolean>;
};

export type CouncilGo = {
  /** Back to wherever this was opened from. */
  back: () => void;
  /** Into the new council, at what there is to set up. */
  toSetup: () => void;
  /** Into a council they were in already. */
  intoApp: () => void;
};

/** Its waits, in ms (`timing` in `@repo/theme/tokens`). */
export type CouncilWaits = {
  /** `searchDebounce` */
  typing: number;
  /** `setUpBeat` */
  beat: number;
  /** `setUpLongest` */
  longest: number;
};

/** What is said of the council before there is one. */
type Draft = {
  type: CouncilType | null;
  /** Typed only for a council of no known type; null until then. */
  ownName: string | null;
  titleKey: string | null;
  ownTitle: string;
};

const NOTHING: Draft = {
  type: null,
  ownName: null,
  titleKey: null,
  ownTitle: "",
};

/** The school, and the address that proved it. */
type Proved = { school: SchoolSummary; email: string | null };

/** The schools one is picked from, and what picking one does. */
type Campuses = {
  schools: readonly SchoolSummary[];
  take: "mine" | "sign-in" | "send";
};

/** How many things a new council gets: a row each, and a tick each. */
const GOTTEN = 2;
const START_FAILED = "council-flow: start failed";

/**
 * What was put in, kept while the app runs for someone who goes back and comes
 * in again. One account's, and forgotten with it.
 */
let left: { userId: string; schoolId: string; draft: Draft } | null = null;

/** Signed out: what was put in was that account's. */
export function forgetCouncilFlow(): void {
  left = null;
}

export type CouncilFlow = ReturnType<typeof useCouncilFlow>;

export function useCouncilFlow({
  app,
  account,
  records,
  offline,
  waits,
  calls,
  say,
  go,
}: {
  app: ClientAnalyticsApp;
  /** Who is signed in. Nothing is asked until that is known. */
  account: { userId: string | null; email: string | null };
  /** Signed in, and on nobody's test bench. */
  records: boolean;
  offline: boolean;
  waits: CouncilWaits;
  calls: CouncilCalls;
  /** Says a failure in a toast, recorded under `track`. */
  say: (line: string, track: string) => void;
  go: CouncilGo;
}) {
  const record = useStartFunnel({ app, enabled: records });
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const activeChapterId = useActiveChapterId();
  const signedIn = account.userId !== null;

  const mine = useMySchools({ enabled: signedIn });
  const bySignIn = useProveSchoolBySignIn();
  const sendCode = useStartSchoolVerification();
  const checkCode = useConfirmSchoolVerification();
  const create = useCreateCouncil();
  const named = useNameStep();

  const [at, setAt] = useState<Exclude<CouncilStep, "opening" | "code"> | null>(
    null,
  );
  const [proved, setProved] = useState<Proved | null>(null);
  const [campuses, setCampuses] = useState<Campuses | null>(null);
  const [typedSchool, setTypedSchool] = useState("");
  const [looking, setLooking] = useState(false);
  const [draft, setDraft] = useState<Draft>(NOTHING);
  const [made, setMade] = useState<{ id: string; name: string } | null>(null);
  const [ticked, setTicked] = useState(0);
  const [entering, setEntering] = useState<string | null>(null);
  const [failed, setFailed] = useState<ActionFailure | null>(null);
  /** Its name, on the banner over the code. */
  const [sendsToName, setSendsToName] = useState("");
  /** The school the next code is for, which the code then proves. */
  const sendsTo = useRef<{ id: string } | null>(null);
  const opened = useRef(false);
  const making = useRef(false);
  const described = useRef(false);
  // A browser can leave a page that has nothing to press.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const schoolId = proved?.school.id ?? null;
  const councils = useSchoolCouncils(schoolId);
  const join = useAskToJoinCouncil(schoolId);

  /* The school, and the email that proves it. */

  function prove({ school, verified_email }: MySchool) {
    setProved({ school, email: verified_email ?? null });
    setDraft(
      left?.userId === account.userId && left?.schoolId === school.id
        ? left.draft
        : NOTHING,
    );
    setAt("councils");
  }

  function verified(answer: MySchool) {
    record({ step: "verify-school", outcome: "finished" });
    prove(answer);
  }

  function schoolFailed(cause: unknown) {
    record({
      step: "verify-school",
      outcome: "failed",
      reason: startFailureOf(cause, offline),
    });
  }

  const form = useEmailCodeForm({
    words: {
      send: START_WORDS.sendCode,
      confirm: START_WORDS.continue,
      notAnEmail: START_WORDS.notASchoolEmail,
      sendFailed: START_WORDS.codeFailed,
      confirmFailed: START_WORDS.codeCheckFailed,
    },
    codeLength: SCHOOL_CODE_LENGTH,
    refusals: "school.",
    isEmail: isPlainSchoolEmail,
    send: {
      isPending: sendCode.isPending,
      mutateAsync: async (email) => {
        try {
          const sent = await sendCode.mutateAsync({
            schoolId: sendsTo.current!.id,
            email,
          });
          return {
            email: sent.email,
            resend_after_seconds:
              sent.resend_after_seconds ?? SCHOOL_CODE_RESEND_SECONDS,
          };
        } catch (cause) {
          schoolFailed(cause);
          // What was refused is the address, whichever step sent it.
          setAt("email");
          throw cause;
        }
      },
    },
    confirm: {
      isPending: checkCode.isPending,
      mutateAsync: async (code) => {
        try {
          verified(
            await checkCode.mutateAsync({
              schoolId: sendsTo.current!.id,
              code,
            }),
          );
        } catch (cause) {
          schoolFailed(cause);
          throw cause;
        }
      },
    },
    onConfirmed: () => undefined,
    sayFailed: (line) => say(line, "council-flow: school email failed"),
  });

  function schoolsFor(email: string) {
    return queryClient.fetchQuery({
      ...schoolsForDomainQuery(client, domainOf(email)),
      retry: false,
    });
  }

  /** Someone who signed in with their school's address has proved it. */
  async function signInProves(school: SchoolSummary) {
    try {
      verified(await bySignIn.mutateAsync(school.id));
    } catch {
      // Whatever it was, a code to an address there still can.
      form.setEmail(account.email ?? "");
      setAt("email");
    }
  }

  async function begin(schools: readonly MySchool[]) {
    if (schools.length === 1) return prove(schools[0]!);
    if (schools.length > 1) {
      setCampuses({
        schools: schools.map((each) => each.school),
        take: "mine",
      });
      return setAt("campus");
    }
    const email = account.email ?? "";
    if (!isPlainSchoolEmail(email)) return setAt("email");
    const found = await schoolsFor(email).catch(() => []);
    if (found.length === 1) return signInProves(found[0]!);
    if (found.length > 1) {
      setCampuses({ schools: found, take: "sign-in" });
      return setAt("campus");
    }
    if (isEdu(email)) form.setEmail(email);
    setAt("email");
  }
  const beginRef = useRef(begin);
  useEffect(() => {
    beginRef.current = begin;
  });
  const schools = mine.data;
  useEffect(() => {
    if (!schools || opened.current) return;
    opened.current = true;
    void beginRef.current(schools);
  }, [schools]);

  /** Whose address it is, then the code to it. */
  async function send() {
    if (busy) return;
    const email = form.email.trim();
    if (form.main.unmet || !isPlainSchoolEmail(email)) return form.main.press();
    setLooking(true);
    try {
      const found = await schoolsFor(email);
      if (found.length === 1) {
        sendTo(found[0]!.id, shortOf(found[0]!));
      } else if (found.length > 1) {
        setCampuses({ schools: found, take: "send" });
        setAt("campus");
      } else if (isEdu(email)) {
        setAt("school");
      } else {
        form.refuse(START_WORDS.notASchoolEmail);
      }
    } catch (cause) {
      schoolFailed(cause);
      say(
        toastLine(
          START_WORDS.codeFailed,
          errorCopy(cause, START_WORDS.codeFailed),
        ),
        "council-flow: school lookup failed",
      );
    } finally {
      setLooking(false);
    }
  }

  function sendTo(id: string, short: string) {
    sendsTo.current = { id };
    setSendsToName(short);
    form.main.press();
  }

  function pickSchool({ id, name, short }: FoundSchool) {
    if (busy) return;
    setTypedSchool(name);
    sendTo(id, short ?? name);
  }

  function pickCampus(id: string) {
    const school = campuses?.schools.find((each) => each.id === id);
    if (!school || !campuses || busy) return;
    if (campuses.take === "send") return sendTo(id, shortOf(school));
    if (campuses.take === "sign-in") return void signInProves(school);
    const own = schools?.find((each) => each.school.id === id);
    if (own) prove(own);
  }

  const busy = looking || form.pending || bySignIn.isPending;
  const proving = at === "email" || at === "campus" || at === "school";
  const step: CouncilStep =
    at === null ? "opening" : proving && form.sentTo !== null ? "code" : at;

  // The school goes up as its address is typed.
  const typedDomain = useDebouncedValue(
    at === "email" && isPlainSchoolEmail(form.email)
      ? domainOf(form.email)
      : "",
    waits.typing,
  );
  const recognised = useQuery({
    ...schoolsForDomainQuery(client, typedDomain),
    enabled: signedIn && typedDomain !== "",
    retry: false,
  });
  const theirs =
    typedDomain !== "" && recognised.data?.length === 1
      ? recognised.data[0]!
      : null;

  const typedName = typedSchool.replace(/\s+/g, " ").trim();
  const matches = useTypedSchool(
    step === "school" ? typedName : "",
    waits.typing,
  );
  const schoolFound = matches.named;

  /* Which council, and who is starting it. */

  const existing = councils.data ?? NO_COUNCILS;
  const taken = new Set<string>(existing.map((each) => each.council_type));
  const { type } = draft;
  const short = proved ? shortOf(proved.school) : "";
  const ownName = draft.ownName ?? `${short} `;
  const name = !type
    ? ""
    : type === "other"
      ? ownName.replace(/\s+/g, " ").trim()
      : defaultCouncilName(type, short);
  const nameEnough = name.length > 1 && name !== short;
  const takesOwnTitle = draft.titleKey === COUNCIL_CUSTOM_TITLE_KEY;
  const titles = type
    ? [
        ...pickableCouncilTitles(type),
        { key: COUNCIL_CUSTOM_TITLE_KEY, name: START_WORDS.otherTitle },
      ]
    : [];
  const title = takesOwnTitle
    ? draft.ownTitle.trim()
    : (titles.find(({ key }) => key === draft.titleKey)?.name ?? "");

  function put(patch: Partial<Draft>) {
    const next = { ...draft, ...patch };
    setDraft(next);
    setFailed(null);
    if (account.userId && schoolId) {
      left = { userId: account.userId, schoolId, draft: next };
    }
  }

  async function ask(council: SchoolCouncil) {
    try {
      await join.mutateAsync(council.id);
    } catch (cause) {
      say(
        failureLine(cause, START_WORDS.askFailed),
        "council-flow: ask failed",
      );
    }
  }

  /* The council itself. */

  const open = made !== null && activeChapterId === made.id;
  const channels = useChannels({ enabled: open });
  const count = channels.isSuccess
    ? foundingChannelNames(channels.data).length
    : null;
  const things = [
    {
      key: "you" as const,
      words: START_WORDS.asTitle(named.shown, title),
      known: made !== null,
      has: true,
    },
    {
      key: "channels" as const,
      words: count ? START_WORDS.channels(count) : START_WORDS.channelsNamed,
      known: open && !channels.isPending,
      has: !!count,
    },
  ];
  const rows = things.map(({ key, words, has }, index): CouncilRow => {
    const state = index >= ticked ? "doing" : has ? "done" : "missed";
    return {
      key,
      words,
      state,
      spoken: `${words}, ${START_WORDS.rowState[state]}`,
    };
  });

  const next = things[ticked];
  const due = at === "starting" && (next ? next.known : true);
  useEffect(() => {
    if (!due) return;
    const timer = setTimeout(
      () => {
        if (ticked < GOTTEN) setTicked(ticked + 1);
        else setAt("waiting");
      },
      ticked === 0 ? 0 : waits.beat,
    );
    return () => clearTimeout(timer);
  }, [due, ticked, waits.beat]);
  // A read that never answers doesn't keep anyone.
  const isMade = made !== null;
  useEffect(() => {
    if (!isMade) return;
    const timer = setTimeout(
      () => setAt((now) => (now === "starting" ? "waiting" : now)),
      waits.longest,
    );
    return () => clearTimeout(timer);
  }, [isMade, waits.longest]);

  /** Makes a council their space, and says so when it couldn't. */
  async function select(id: string): Promise<boolean> {
    if (!(await calls.selectChapter(id).catch(() => false))) return false;
    // The channel list is keyed without the space it is of.
    queryClient.removeQueries({ queryKey: CHANNEL_LIST_KEY });
    return true;
  }

  async function enter(council: { id: string; name: string }) {
    if (entering) return;
    setEntering(council.id);
    const isOwn = made?.id === council.id;
    const may = isOwn || !calls.mayLeave || (await calls.mayLeave());
    if (may) {
      if ((isOwn && open) || (await select(council.id))) {
        return isOwn ? go.toSetup() : go.intoApp();
      }
      say(START_WORDS.openFailed(council.name), "council-flow: open failed");
    }
    setEntering(null);
  }

  /**
   * The name first, so its founder is a person in it from the moment it
   * exists; then the council. What doesn't happen is said on the step before,
   * where one press does the rest of it.
   */
  async function start() {
    if (making.current || made || !schoolId || !type || !title) return;
    making.current = true;
    setFailed(null);
    try {
      if (calls.mayLeave && !(await calls.mayLeave())) return;
      if (!described.current) {
        record({ step: "describe-council", outcome: "finished" });
      }
      described.current = true;
      record({ step: "open-council", outcome: "reached" });
      if (!onlineManager.isOnline()) {
        record({ step: "open-council", outcome: "failed", reason: "offline" });
        say(toastLine(START_WORDS.councilFailed, OFFLINE_COPY), START_FAILED);
        return;
      }
      setAt("starting");
      let cause: unknown;
      const saved = await named.save((caught) => {
        cause = caught;
      });
      if (!saved) {
        // The step says why, under its own name.
        startFailed(cause);
        setAt("you");
        return;
      }
      let council: { id: string; name: string };
      try {
        council = await create.mutateAsync({
          school_id: schoolId,
          council_type: type,
          name,
          title_key: draft.titleKey!,
          ...(takesOwnTitle ? { custom_title: title } : {}),
          accept_terms_privacy: true,
        });
      } catch (caught) {
        refused(caught);
        return;
      }
      record({ step: "open-council", outcome: "finished" });
      forgetCouncilFlow();
      setMade({ id: council.id, name: council.name });
      // It exists either way, and the last step's button goes into it.
      const selected = await select(council.id);
      if (!selected) setAt("waiting");
      else if (!here.current) go.toSetup();
    } finally {
      making.current = false;
    }
  }

  function startFailed(cause: unknown) {
    record({
      step: "open-council",
      outcome: "failed",
      reason: startFailureOf(cause, offline || !onlineManager.isOnline()),
    });
  }

  function refused(caught: unknown) {
    startFailed(caught);
    const line = councilStepErrorCopy(caught, START_WORDS.councilFailed);
    if (codeOf(caught) === COUNCIL_TYPE_TAKEN_CODE) {
      // Someone else started it meanwhile: its row now says who.
      void councils.refetch();
      say(line, "council-flow: already on Frapp");
      setAt("councils");
      return;
    }
    setAt("you");
    setFailed(actionFailure(caught, line));
  }

  const funnelStep =
    step === "opening"
      ? null
      : proving
        ? ({ step: "verify-school" } as const)
        : step === "councils" || step === "council-name" || step === "you"
          ? ({ step: "describe-council" } as const)
          : null;
  useStartStepReached(record, funnelStep);

  // What keeps a step from being drawn at all, with a way to ask again.
  const lost =
    at === null && mine.isError
      ? { line: START_WORDS.schoolsFailed, of: mine }
      : at === "councils" && councils.isError && !councils.data
        ? { line: START_WORDS.councilsFailed, of: councils }
        : null;

  return {
    step,
    /** Whether there is anything to draw yet, over the bare room. */
    known:
      step !== "opening" &&
      (step !== "councils" || councils.data !== undefined),
    /** What the step is called, and whether that is on the screen. */
    title: ((): { label: string; shown: boolean; line: string | null } => {
      switch (step) {
        case "opening":
        case "email":
          return { label: START_WORDS.schoolEmail, shown: false, line: null };
        case "campus":
          return { label: START_WORDS.whichSchool, shown: true, line: null };
        case "school":
          return { label: START_WORDS.school, shown: false, line: null };
        case "code":
          return {
            label: START_WORDS.codeTitle,
            shown: true,
            line: START_WORDS.codeLine(form.sentTo ?? ""),
          };
        case "councils":
          return {
            label: START_WORDS.whichCouncil,
            shown: true,
            line: proved?.school.name ?? null,
          };
        case "council-name":
          return { label: START_WORDS.councilName, shown: false, line: null };
        case "you":
          return { label: START_WORDS.nameTitle, shown: true, line: null };
        case "starting":
          return {
            label: START_WORDS.startingCouncil(name),
            shown: true,
            line: null,
          };
        case "waiting":
          return {
            label: START_WORDS.contacted,
            shown: true,
            line: START_WORDS.meanwhile,
          };
      }
    })(),
    failure: lost
      ? {
          title: ERROR_CARD_WORDS.title,
          line: lost.line,
          retrying: lost.of.isFetching,
          retry: () => void lost.of.refetch(),
        }
      : null,
    house: houseAt(),

    /** The email, and the code sent to it. */
    form,
    typeEmail: (typed: string) => {
      if (!busy) form.setEmail(typed);
    },
    send: () => void send(),
    /** An address is being looked up, or a code sent or checked. */
    busy,

    campuses: campuses?.schools ?? [],
    pickCampus,

    /** The school an address no school is known by is at. */
    typedSchool,
    typeSchool: setTypedSchool,
    schools: matches.rows.length > 0 && !schoolFound ? matches : null,
    schoolFound: schoolFound !== null,
    /** Looking for it failed. */
    searchFailure: matches.error
      ? actionFailure(matches.error, START_WORDS.searchFailed)
      : null,
    pickSchool,
    sendToSchool: () => {
      if (schoolFound) pickSchool(schoolFound);
    },

    /** The councils there already, and how they stand to each. */
    existing,
    ask: (council: SchoolCouncil) => void ask(council),
    askingId: join.isPending ? join.variables : null,
    /** The ones there are to start. */
    types: COUNCIL_TYPES.filter(
      (each) => each === "other" || !taken.has(each),
    ).map((each) => ({ type: each, label: COUNCIL_PROFILES[each].label })),
    pickType: (picked: CouncilType) => {
      // A title picked for another type isn't one this type has.
      put(
        picked === type ? {} : { type: picked, titleKey: null, ownTitle: "" },
      );
      setAt(picked === "other" ? "council-name" : "you");
    },

    /** The council's name, as its founder types it. */
    ownName,
    ownNameMax: COUNCIL_NAME_MAX,
    typeName: (typed: string) => put({ ownName: typed }),
    nameEnough,
    toYou: () => {
      if (nameEnough) setAt("you");
    },

    named: named.locked ? { ...named, asks: false } : named,
    titles,
    titleKey: draft.titleKey,
    pickTitle: (key: string) => put({ titleKey: key }),
    /** They write their own, or null. */
    ownTitle: takesOwnTitle ? draft.ownTitle : null,
    typeTitle: (typed: string) => put({ ownTitle: typed }),
    /** Why it can't be started yet, once there is a name. */
    unmet: title ? null : START_WORDS.needed("Title"),
    start: () => void start(),
    startFailure: failed,

    rows,

    /** Where the approval goes. */
    approvalEmail: proved?.email ?? null,
    /** Into the new council, or one they are in already. */
    enter: () => {
      if (made) void enter(made);
    },
    enterOther: (council: SchoolCouncil) => void enter(council),
    enteringId: entering,

    /**
     * One step back, or null while the council is being made: it may exist a
     * moment later, and there is no going back from that but into it.
     */
    back: ((): (() => void) | null => {
      switch (step) {
        case "opening":
        case "email":
        case "councils":
          return go.back;
        case "campus":
          return campuses?.take === "send" ? () => setAt("email") : go.back;
        case "school":
          return () => setAt("email");
        case "code":
          return () => {
            form.useAnother();
            setAt("email");
          };
        case "council-name":
          return () => setAt("councils");
        case "you":
          return () => {
            setFailed(null);
            setAt(type === "other" ? "council-name" : "councils");
          };
        case "starting":
          return null;
        case "waiting":
          return () => {
            if (made) void enter(made);
          };
      }
    })(),
  };

  function houseAt(): HouseView {
    switch (step) {
      case "opening":
        return councilRoom({});
      case "email":
        return councilRoom({
          name: theirs ? shortOf(theirs) : "",
          look: "banner",
        });
      case "campus":
        return councilRoom({});
      case "school":
        return councilRoom({
          name: schoolFound ? (schoolFound.short ?? schoolFound.name) : "",
          look: "banner",
        });
      case "code":
        return councilRoom({
          name: sendsToName,
          code: form.code,
        });
      case "councils":
        return councilRoom({ name: short, known: true });
      case "council-name":
        return councilRoom({
          type,
          name: ownName,
          known: true,
          look: "banner",
        });
      case "you":
        return councilRoom({
          type,
          name,
          known: true,
          seat: { title, name: named.shown },
          look: "seat",
        });
      case "starting":
      case "waiting":
        return councilRoom({
          type,
          name,
          known: true,
          seat: { title, name: named.shown },
          started: made !== null,
          waiting: step === "waiting",
        });
    }
  }
}

const NO_COUNCILS: readonly SchoolCouncil[] = [];

function shortOf({ short_name, name }: SchoolSummary): string {
  return short_name?.trim() || name;
}

function domainOf(email: string): string {
  return email
    .trim()
    .slice(email.trim().lastIndexOf("@") + 1)
    .toLowerCase();
}

function isEdu(email: string): boolean {
  return /\.edu$/i.test(email.trim());
}
