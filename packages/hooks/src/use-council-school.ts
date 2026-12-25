"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { codeOf } from "@repo/api-sdk";
import {
  can,
  COUNCIL_SCHOOL_REFUSAL,
  isCouncilSchoolAddress,
  SCHOOL_PIECES_START,
  schoolPageFor,
  schoolPieceGroups,
  schoolPieces,
  schoolWrongAddressLine,
  toggleSchoolPiece,
  type SchoolPage,
  type SchoolPiece,
  type ShellAccess,
} from "@repo/validation";
import {
  COUNCIL_SCHOOL_WORDS as WORDS,
  schoolPageViews,
  schoolShareName,
  type CouncilSchool,
  type SchoolPageView,
  type SchoolShare,
} from "./council-school";
import { errorCopy, failureLine } from "./error-copy";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { useFieldFailure, type Tell } from "./use-failure-line";

const schoolKeys = {
  shares: (councilId: string | null) => ["council-school", councilId] as const,
  preview: (councilId: string | null) =>
    ["council-school", councilId, "preview"] as const,
  mine: (userId: string) => ["school-pages", userId] as const,
};

/** Who adds a school address: a council's officer who runs recruitment. */
export function canShareWithSchool(access: ShellAccess): boolean {
  return (
    access.kind === "council" &&
    can("council:recruitment_manage", access.permissions)
  );
}

/** The addresses the council shares with. */
export function useSchoolShares({ enabled }: { enabled: boolean }) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  return useQuery({
    queryKey: schoolKeys.shares(councilId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/council/school-shares", {
        signal,
      });
      if (error) throw error;
      return data as CouncilSchool;
    },
    enabled: enabled && !!councilId,
  });
}

/**
 * Add a school address, and Change what they see on one: the address, the
 * ticks, and the page those ticks make. Every read of the preview is logged
 * per candidate, so it is read when `previewing` and held while the form is
 * open.
 */
export function useSchoolShareForm({
  share,
  school,
  previewing,
  onSaved,
}: {
  /** The address being changed, or `null` for a new one. */
  share: SchoolShare | null;
  school: Pick<CouncilSchool, "domains" | "recruits">;
  previewing: boolean;
  onSaved: () => void;
}) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  const queryClient = useQueryClient();
  const groups = schoolPieceGroups(school.recruits);
  const offered = groups.flatMap((group) =>
    group.pieces.map(({ piece }) => piece),
  );
  const [start] = useState<SchoolPiece[]>(() =>
    schoolPieces(share?.pieces ?? SCHOOL_PIECES_START).filter((piece) =>
      offered.includes(piece),
    ),
  );
  const [email, setEmail] = useState("");
  const [ticked, setTicked] = useState(start);
  const field = useFieldFailure();
  const line = share ? WORDS.saveFailed : WORDS.addFailed;

  const preview = useQuery({
    queryKey: schoolKeys.preview(councilId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET(
        "/v1/council/school-shares/preview",
        { signal },
      );
      if (error) throw error;
      return data as SchoolPage;
    },
    enabled: previewing && !!councilId,
    staleTime: Infinity,
    gcTime: 0,
  });

  const save = useMutation({
    mutationKey: ["council-school", share ? "change" : "add"],
    // An add whose answer was lost would come back as "already shared".
    retry: false,
    mutationFn: async () => {
      const { data, error } = share
        ? await client.PATCH("/v1/council/school-shares/{id}", {
            params: { path: { id: share.id } },
            body: { pieces: ticked },
          })
        : await client.POST("/v1/council/school-shares", {
            body: { email: email.trim(), pieces: ticked },
          });
      if (error) throw error;
      return data as CouncilSchool;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(schoolKeys.shares(councilId), saved);
      void queryClient.invalidateQueries({ queryKey: ["setup-checklist"] });
      onSaved();
    },
    onError: (error) => {
      // Someone else added it or stopped sharing with it: the list says so.
      const code = codeOf(error);
      if (
        code === COUNCIL_SCHOOL_REFUSAL.notFound ||
        code === COUNCIL_SCHOOL_REFUSAL.exists
      ) {
        void queryClient.invalidateQueries({
          queryKey: schoolKeys.shares(councilId),
          exact: true,
        });
      }
      field.say(error, errorCopy(error, line), line);
    },
  });

  const wrongAddress = (typed: string) =>
    typed.trim() !== "" && !isCouncilSchoolAddress(typed, school.domains);
  const checkAddress = () => {
    if (!wrongAddress(email)) return true;
    field.refuse(schoolWrongAddressLine(school.domains));
    return false;
  };
  const tickedSame =
    ticked.length === start.length &&
    ticked.every((piece, at) => piece === start[at]);

  return {
    groups,
    email,
    setEmail: (typed: string) => {
      field.clear();
      setEmail(typed);
    },
    /** On leaving the field. */
    checkAddress,
    problem: field.error,
    failure: field.failure,
    isTicked: (piece: SchoolPiece) => ticked.includes(piece),
    toggle: (piece: SchoolPiece, on: boolean) => {
      // A refused address stays refused until the address changes.
      if (!field.error) field.clear();
      setTicked((held) => toggleSchoolPiece(held, piece, on));
    },
    changed: !tickedSame || email !== "",
    unmet:
      !share && !isCouncilSchoolAddress(email, school.domains)
        ? email.trim() === ""
          ? WORDS.needAddress
          : WORDS.needSchoolAddress
        : ticked.length === 0
          ? WORDS.needPiece
          : null,
    pending: save.isPending,
    save: () => {
      if (save.isPending || ticked.length === 0) return;
      if (share && tickedSame) return onSaved();
      if (!share && (email.trim() === "" || !checkAddress())) return;
      field.clear();
      save.mutate();
    },
    preview: {
      page: preview.data ? schoolPageFor(preview.data, ticked) : null,
      failed: preview.isError && !preview.data,
      error: preview.error,
      retry: () => void preview.refetch(),
    },
  };
}

/** Stop sharing, after asking. */
export function useStopSharing(tell: Tell) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState<SchoolShare | null>(null);
  const stop = useMutation({
    mutationKey: ["council-school", "stop"],
    mutationFn: async (id: string) => {
      const { data, error } = await client.DELETE(
        "/v1/council/school-shares/{id}",
        { params: { path: { id } } },
      );
      if (error) throw error;
      return data as CouncilSchool;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(schoolKeys.shares(councilId), saved);
      void queryClient.invalidateQueries({ queryKey: ["setup-checklist"] });
      setAsking(null);
    },
    onError: (error) => {
      setAsking(null);
      // Someone else stopped it first: what was asked for is done.
      if (codeOf(error) === COUNCIL_SCHOOL_REFUSAL.notFound) {
        void queryClient.invalidateQueries({
          queryKey: schoolKeys.shares(councilId),
          exact: true,
        });
        return;
      }
      tell(failureLine(error, WORDS.stopFailed), "failed");
    },
  });
  return {
    ask: setAsking,
    asking: asking !== null,
    title: asking ? WORDS.stopTitle(schoolShareName(asking)) : "",
    cancel: () => {
      if (!stop.isPending) setAsking(null);
    },
    pending: stop.isPending,
    confirm: () => {
      if (asking && !stop.isPending) stop.mutate(asking.id);
    },
  };
}

/** The pages councils share with whoever is signed in (`/school`). */
export function useMySchoolPages(userId: string) {
  const client = useFrappClient();
  return useQuery({
    queryKey: schoolKeys.mine(userId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/school-pages/mine", {
        signal,
      });
      if (error) throw error;
      return data as SchoolPage[];
    },
  });
}

/** The list on show, falling back when its ticks are cleared. */
export function useSchoolPageView(page: SchoolPage | null) {
  const [picked, setPicked] = useState<SchoolPageView>("candidates");
  const views = page ? schoolPageViews(page) : [];
  return {
    views,
    view: views.some(({ value }) => value === picked)
      ? picked
      : (views[0]?.value ?? null),
    setView: setPicked,
  };
}
