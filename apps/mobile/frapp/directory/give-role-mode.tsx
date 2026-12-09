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
import { ActionBar } from "../ui/action-bar";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { PickerList } from "../ui/picker";
import { Sheet } from "../ui/sheet";
import { toast, toastLine } from "../ui/toast";

type Result = { outcome: GiveRoleOutcome; message: string | null };

export type GiveRoleMode = ReturnType<typeof useGiveRoleMode>;

/**
 * Giving one role to several members (R8Bulk), on the phone. It mirrors
 * web's `frapp/directory/give-role-mode.tsx`: a mode from the Directory's
 * "...", so the boxes exist only while it is on. Choose members, then Give a
 * role in the floating bar; each member is saved on its own
 * (`POST /v1/members/give-role`), and each row then says what happened to
 * them: given, already held, not given (with the API's reason), or didn't
 * go through, which "Try those again" asks again for those alone. Leaving
 * the mode clears the choice and the answers.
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
          toast({ line: toastLine(WORDS.failed, errorCopy(error)) }),
      },
    );
  };
  const failedIds = [...results]
    .filter(([, result]) => result.outcome === "failed")
    .map(([id]) => id);
  const toggle = (row: DirectoryRow) =>
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(row.member.id)) next.delete(row.member.id);
      else next.add(row.member.id);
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
    toggle,
    checkbox: (row: DirectoryRow): ReactNode => (
      <Checkbox
        checked={chosen.has(row.member.id)}
        onCheckedChange={() => toggle(row)}
        wordless
      >
        {WORDS.choose(row.name)}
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
 * The floating bar while the mode is on (R8Bulk on the phone): how many
 * are chosen, then Give a role, which opens the roles the viewer may give
 * (with a find line past eight) and gives the one picked. Once some saves
 * broke, "Try those again" sits beside it. The header's close leaves.
 */
export function GiveRoleBar({
  mode,
  dir,
}: {
  mode: GiveRoleMode;
  dir: Directory;
}) {
  const [picking, setPicking] = useState(false);
  const none = mode.chosen.size === 0;
  return (
    <>
      <ActionBar
        summary={{ title: WORDS.chosen(mode.chosen.size) }}
        options={
          mode.failedIds.length > 0 ? (
            <Button
              size="base"
              variant="quiet"
              label={WORDS.retryFailed}
              pending={mode.pending}
              onPress={mode.retryFailed}
            />
          ) : undefined
        }
        main={{
          label: WORDS.giveRole,
          symbol: "invite",
          unmet: none ? WORDS.pickSomeoneFirst : null,
          pending: mode.pending,
          onPress: () => setPicking(true),
        }}
      />
      <Sheet
        open={picking}
        onClose={() => setPicking(false)}
        title={WORDS.giveRole}
        height="tall"
      >
        <PickerList
          value={null}
          options={dir.givableRoles.map((role) => ({
            value: role.id,
            label: role.name,
          }))}
          onPick={(roleId) => {
            setPicking(false);
            mode.give(roleId);
          }}
        />
      </Sheet>
    </>
  );
}
