"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { codeOf } from "@repo/api-sdk";
import { can, COUNCIL_EVENT_REFUSAL } from "@repo/validation";
import { councilEventPollMs } from "./council-events";
import {
  COUNCIL_VISIT_MANAGE,
  COUNCIL_VISIT_WORDS as WORDS,
  type CouncilVisit,
  type CouncilVisitDetail,
} from "./council-visits";
import { canTryAgain, failureLine } from "./error-copy";
import type { WhoChoice, WhoSubmit } from "./event-who-choices";
import { overHeldRow } from "./held-row";
import { useTaskWhoChoices } from "./task-who-finder";
import {
  actionFailure,
  type ActionFailure,
  type Tell,
} from "./use-failure-line";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { useMyPermissions } from "./use-user";

/** Every chapter's reads, for a check-in that may be another chapter's. */
export const councilVisitKeys = ["council-visits"] as const;

/**
 * A chapter's side of its council's events (#8909): the list Up next, Needs
 * you and Calendar draw from, one event, and picking who goes. Keyed by the
 * chapter, so a switch never shows another chapter's.
 */
const keys = {
  all: (chapterId: string | null) => [...councilVisitKeys, chapterId] as const,
  list: (chapterId: string | null) => [...keys.all(chapterId), "list"] as const,
  visit: (chapterId: string | null, id: string) =>
    [...keys.all(chapterId), "visit", id] as const,
};

/**
 * The council's events that ask something of this chapter. Pass
 * `enabled: false` for a council, which has its own calendar.
 */
export function useCouncilVisits({ enabled = true } = {}) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: keys.list(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/council-events", {
        signal,
      });
      if (error) throw error;
      return (data ?? []) as CouncilVisit[];
    },
    enabled: enabled && !!chapterId,
    staleTime: 60_000,
  });
}

/** Whether the viewer picks who goes for the chapter. */
export function useManagesCouncilVisits({ enabled = true } = {}): boolean {
  const granted = useMyPermissions({ enabled }).data?.permissions as
    readonly string[] | undefined;
  return can(COUNCIL_VISIT_MANAGE, granted);
}

/** One event, live while people check in. */
export function useCouncilVisit(id: string) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const read = useQuery({
    queryKey: keys.visit(chapterId, id),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/council-events/{id}", {
        params: { path: { id } },
        signal,
      });
      if (error) throw error;
      return data as CouncilVisitDetail;
    },
    enabled: !!chapterId && !!id,
    refetchInterval: (query) =>
      councilEventPollMs(query.state.data, Date.now()),
  });
  return { ...read, data: overHeldRow(read, null).data };
}

/** Whether the read failed because the event is gone, not because it didn't load. */
export function councilVisitIsGone(error: unknown): boolean {
  return codeOf(error) === COUNCIL_EVENT_REFUSAL.notFound;
}

/** Every write answers with the event as it now is; the lists read again. */
function useVisitWrite<Variables>(
  id: string,
  name: string,
  write: (variables: Variables) => Promise<CouncilVisitDetail>,
) {
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["council-visits", name],
    mutationFn: write,
    onSuccess: (saved) => {
      queryClient.setQueryData(keys.visit(chapterId, id), saved);
      void queryClient.invalidateQueries({ queryKey: keys.list(chapterId) });
    },
  });
}

/** What can be changed on the page, beside Add people. */
export function useCouncilVisitActions(id: string, tell: Tell) {
  const client = useFrappClient();
  const path = { id };
  const refused = (error: unknown, line: string, again: () => void) =>
    tell(
      failureLine(error, line),
      "failed",
      canTryAgain(error) ? again : undefined,
    );

  const answer = useVisitWrite(id, "answer", async (cant: boolean) => {
    const { data, error } = await client.PUT(
      "/v1/council-events/{id}/my-answer",
      { params: { path }, body: { cant } },
    );
    if (error) throw error;
    return data as CouncilVisitDetail;
  });
  const remove = useVisitWrite(id, "remove", async (userId: string) => {
    const { data, error } = await client.DELETE(
      "/v1/council-events/{id}/going/{userId}",
      { params: { path: { id, userId } } },
    );
    if (error) throw error;
    return data as CouncilVisitDetail;
  });
  const role = useVisitWrite(
    id,
    "role",
    async (body: { label: string; user_id: string | null }) => {
      const { data, error } = await client.PUT(
        "/v1/council-events/{id}/roles",
        {
          params: { path },
          body,
        },
      );
      if (error) throw error;
      return data as CouncilVisitDetail;
    },
  );

  const setCant = (cant: boolean) =>
    answer.mutate(cant, {
      onError: (error) =>
        refused(error, WORDS.answerFailed, () => setCant(cant)),
    });
  const takeOff = (userId: string) =>
    remove.mutate(userId, {
      onError: (error) =>
        refused(error, WORDS.removeFailed, () => takeOff(userId)),
    });
  const choose = (label: string, userId: string | null) =>
    role.mutate(
      { label, user_id: userId },
      {
        onError: (error) =>
          refused(error, WORDS.chooseFailed, () => choose(label, userId)),
      },
    );

  return {
    setCant,
    answering: answer.isPending,
    takeOff,
    /** The person being taken off, so their row waits. */
    takingOff: remove.isPending ? remove.variables : null,
    choose,
    /** The role being filled, so its row waits. */
    choosing: role.isPending ? role.variables.label : null,
  };
}

/**
 * Everyone active in the chapter: who can go or fill a role, and at an event
 * asked of everyone, who isn't here yet.
 */
export function useVisitPeople(enabled: boolean) {
  const who = useTaskWhoChoices({ sets: false, enabled });
  const people = useMemo(
    () => who.choices.filter((choice) => choice.kind === "person"),
    [who.choices],
  );
  return { people, loading: who.loading };
}

/**
 * Add people on a council's event, as on a group task (`useTaskAddPeople`):
 * the finder over who is going, and the picks go together on Add.
 */
export function useVisitAddPeople(
  visit: CouncilVisitDetail,
  enabled: boolean,
): {
  choices: WhoChoice[];
  loading: boolean;
  picked: (choice: WhoChoice) => boolean;
  held: (choice: WhoChoice) => boolean;
  toggle: (choice: WhoChoice, on: boolean) => void;
  submit: WhoSubmit;
  dismiss: () => void;
  failure: ActionFailure | null;
  tryAgain: () => void;
} {
  const client = useFrappClient();
  const { people, loading } = useVisitPeople(enabled);
  // Someone who can't make it can be asked again, so only the others are held.
  const going = useMemo(
    () =>
      new Set(
        visit.going_people
          .filter((person) => !person.cant)
          .map((person) => person.user_id),
      ),
    [visit.going_people],
  );
  const choices = useMemo(
    () => [
      ...people
        .filter((person) => !going.has(person.id))
        .map((person) => ({ ...person, section: undefined })),
      ...people
        .filter((person) => going.has(person.id))
        .map((person) => ({ ...person, section: WORDS.alreadyGoing })),
    ],
    [people, going],
  );
  const { mutateAsync, isPending } = useVisitWrite(
    visit.id,
    "add",
    async (userIds: string[]) => {
      const { data, error } = await client.POST(
        "/v1/council-events/{id}/going",
        { params: { path: { id: visit.id } }, body: { user_ids: userIds } },
      );
      if (error) throw error;
      return data as CouncilVisitDetail;
    },
  );
  const [picks, setPicks] = useState<ReadonlySet<string>>(new Set());
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const lastSent = useRef<readonly string[]>([]);
  // A pick added meanwhile, or no longer in the chapter, neither counts nor goes.
  const present = new Set(people.map((person) => person.id));
  const canGo = (userIds: Iterable<string>) =>
    [...userIds].filter((userId) => !going.has(userId) && present.has(userId));
  const adding = canGo(picks);

  const toggle = useCallback(
    (choice: WhoChoice, on: boolean) => {
      if (isPending || going.has(choice.id)) return;
      setFailure(null);
      setPicks((now) => {
        const next = new Set(now);
        if (on) next.add(choice.id);
        else next.delete(choice.id);
        return next;
      });
    },
    [isPending, going],
  );
  const send = async (userIds: string[]) => {
    setFailure(null);
    lastSent.current = userIds;
    try {
      await mutateAsync(userIds);
      setPicks(new Set());
      return true;
    } catch (error) {
      setFailure(actionFailure(error, failureLine(error, WORDS.addFailed)));
      return false;
    }
  };

  return {
    choices,
    loading,
    picked: (choice) => going.has(choice.id) || picks.has(choice.id),
    held: (choice) => going.has(choice.id),
    toggle,
    submit: {
      label: WORDS.add(adding.length),
      track: "council visit: add people",
      unmet: adding.length === 0 ? WORDS.unmet : null,
      pending: isPending,
      onPress: () => send(adding),
    },
    dismiss: () => {
      setPicks(new Set());
      setFailure(null);
    },
    failure,
    tryAgain: () => {
      const again = canGo(lastSent.current);
      if (again.length > 0) void send(again);
      else setFailure(null);
    },
  };
}
