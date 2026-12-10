"use client";

import { useState, type ReactNode } from "react";
import {
  DIRECTORY_WORDS as WORDS,
  giveRoleOutcome,
  giveRoleOutcomeWord,
  useGiveRole,
  type Directory,
  type DirectoryRow,
  type GiveRoleOutcome,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Picker } from "../ui/picker";
import { toast } from "../ui/toast";

type Result = { outcome: GiveRoleOutcome; message: string | null };

export type GiveRoleMode = ReturnType<typeof useGiveRoleMode>;

/**
 * Giving one role to several members (R8Bulk): a mode from the Directory's
 * "...", so the boxes exist only while it is on. Choose members, then pick
 * the role in the header; each member is saved on its own
 * (`POST /v1/members/give-role`), and each row then says what happened to
 * them: given, already held, not given (with the API's reason), or didn't
 * go through, which "Try those again" asks again for those alone. Leaving
 * the mode clears the choice and the answers.
 *
 * The roles offered are the ones the viewer may give (`givableRoles`: never
 * the President's, never one carrying a permission they lack); the API
 * still refuses a member out of their reach, and that member's row says so.
 */
export function useGiveRoleMode(dir: Directory) {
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
          if (given > 0) {
            toast({ line: WORDS.gaveRole(roleName(role), given) });
          }
        },
        onError: (error) =>
          toast({ line: `${WORDS.failed}. ${errorCopy(error)}` }),
      },
    );
  };
  const failedIds = [...results]
    .filter(([, result]) => result.outcome === "failed")
    .map(([id]) => id);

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
    toggle: (row: DirectoryRow) =>
      setChosen((current) => {
        const next = new Set(current);
        if (next.has(row.member.id)) next.delete(row.member.id);
        else next.add(row.member.id);
        return next;
      }),
    checkbox: (row: DirectoryRow): ReactNode => (
      <Checkbox
        checked={chosen.has(row.member.id)}
        onCheckedChange={(checked) =>
          setChosen((current) => {
            const next = new Set(current);
            if (checked) next.add(row.member.id);
            else next.delete(row.member.id);
            return next;
          })
        }
      >
        <span className="fr:sr-only">{WORDS.choose(row.name)}</span>
      </Checkbox>
    ),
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

/**
 * The header while the mode is on (R8Bulk): how many are chosen, the role to
 * give (a find-a-role list, given the moment it's picked) and Cancel. Once
 * some saves broke, "Try those again" asks again for them alone.
 */
export function GiveRoleBar({
  mode,
  dir,
}: {
  mode: GiveRoleMode;
  dir: Directory;
}) {
  const none = mode.chosen.size === 0;
  return (
    <header className="fr:flex fr:h-pane-header fr:shrink-0 fr:items-center fr:gap-2.5 fr:pr-4 fr:pl-pane-pad">
      <h1 className="fr:m-0 fr:min-w-16 fr:flex-1 fr:truncate fr:text-display">
        {WORDS.chosen(mode.chosen.size)}
      </h1>
      {mode.failedIds.length > 0 ? (
        <Button size="small" pending={mode.pending} onClick={mode.retryFailed}>
          {WORDS.retryFailed}
        </Button>
      ) : null}
      <Picker
        label={WORDS.giveRole}
        placeholder={WORDS.giveRole}
        value={null}
        onChange={(roleId) => mode.give(roleId)}
        options={dir.givableRoles.map((role) => ({
          value: role.id,
          label: role.name,
        }))}
        disabled={none || mode.pending}
        align="end"
      />
      <Button size="small" onClick={mode.leave}>
        {mode.failedIds.length === 0 && mode.roleId ? WORDS.done : WORDS.cancel}
      </Button>
    </header>
  );
}
