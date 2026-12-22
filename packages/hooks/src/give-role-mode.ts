"use client";

import { useState } from "react";
import {
  DIRECTORY_WORDS as WORDS,
  giveRoleOutcome,
  giveRoleOutcomeWord,
  type GiveRoleOutcome,
} from "./directory-page";
import type { Directory, DirectoryRow } from "./use-directory";
import { useGiveRole } from "./use-members";
import type { Tell } from "./use-failure-line";

type Result = { outcome: GiveRoleOutcome; message: string | null };

/**
 * Giving one role to several members (R8Bulk): a mode from the Directory's
 * "...", so the boxes exist only while it is on. Choose members, then give a
 * role (web picks it in the header, the phone from its floating bar); each
 * member is saved on its own (`POST /v1/members/give-role`), and each row
 * then says what happened to them: given, already held, not given (with the
 * API's reason), or didn't go through, which "Try those again" asks again
 * for those alone. Leaving the mode clears the choice and the answers.
 *
 * Web's `frapp/directory/give-role-mode.tsx` and the phone's both run it, so
 * the two can't drift; each draws its own box and says a toast its own way
 * (`toast`, and `failedLine` for a give that broke).
 *
 * The roles offered are the ones the viewer may give (`givableRoles`: never
 * the President's, never one carrying a permission they lack); the API
 * still refuses a member out of their reach, and that member's row says so.
 */
export function useGiveRoleMode(
  dir: Pick<Directory, "roles">,
  say: {
    toast: Tell;
    failedLine: (error: unknown) => string;
  },
) {
  const [on, setOn] = useState(false);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [roleId, setRoleId] = useState<string | null>(null);
  const [results, setResults] = useState<ReadonlyMap<string, Result>>(
    new Map(),
  );
  const give = useGiveRole();
  const roleName = (id: string | null) =>
    dir.roles.find((role) => role.id === id)?.name ?? "";

  const leave = () => {
    setOn(false);
    setChosen(new Set());
    setRoleId(null);
    setResults(new Map());
  };
  const send = (role: string, memberIds: readonly string[]) => {
    setRoleId(role);
    give.mutate(
      { role_id: role, member_ids: [...memberIds] },
      {
        onSuccess: (answers) => {
          setResults((current) => {
            const next = new Map(current);
            for (const answer of answers) {
              next.set(answer.member_id, {
                outcome: giveRoleOutcome(answer),
                message: answer.message,
              });
            }
            return next;
          });
          const given = answers.filter((a) => a.outcome === "given").length;
          if (given > 0) say.toast(WORDS.gaveRole(roleName(role), given));
        },
        onError: (error) => say.toast(say.failedLine(error), "failed"),
      },
    );
  };
  const failedIds = [...results]
    .filter(([, result]) => result.outcome === "failed")
    .map(([id]) => id);
  /** Chooses the member, or not; `undefined` flips them. */
  const choose = (row: DirectoryRow, checked?: boolean) =>
    setChosen((current) => {
      const next = new Set(current);
      const id = row.member.id;
      if (checked ?? !next.has(id)) next.add(id);
      else next.delete(id);
      return next;
    });

  return {
    on,
    enter: () => setOn(true),
    leave,
    chosen,
    roleId,
    pending: give.isPending,
    failedIds,
    // A new give starts a new round: the last round's answers were for
    // another role, so they go, and "Try those again" can only resend this
    // round's failures with this round's role.
    give: (role: string) => {
      setResults(new Map());
      send(role, [...chosen]);
    },
    retryFailed: () => {
      if (roleId && failedIds.length > 0) send(roleId, failedIds);
    },
    toggle: (row: DirectoryRow) => choose(row),
    choose,
    /** What happened to this member (by `members.id`), once a role was given. */
    resultOf: (memberId: string) => {
      const result = results.get(memberId);
      if (!result) return null;
      const word = giveRoleOutcomeWord(result.outcome);
      return {
        outcome: result.outcome,
        line:
          result.outcome === "refused" && result.message
            ? `${word}: ${result.message}`
            : word,
      };
    },
  };
}
