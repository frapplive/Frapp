"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { memberViewVocabulary, vocab } from "@repo/org-archetypes";
import {
  MEMBER_FIELDS_COPY,
  NICKNAME_COPY,
  PEOPLE_SETTINGS_COPY,
  canAll,
  memberFieldSortPatches,
  type ChapterCustomField,
} from "@repo/validation";
import { defaultInviteRoleChoices, parseChapterRoles } from "./chapter-roles";
import { settingsOnPage, type SettingsPagesContext } from "./settings-pages";
import { useCurrentChapter } from "./use-chapters";
import { useCustomFields, useUpdateCustomField } from "./use-custom-fields";
import { useActiveChapterId } from "./use-frapp-client";
import {
  useChapterLinks,
  useCreateChapterLink,
  useInvitableRoleIds,
  useRevokeInvite,
  type ChapterLinkView,
  type InviteListItem,
} from "./use-invites";
import {
  useReorderPledgeClasses,
  usePledgeClasses,
  type PledgeClass,
} from "./use-pledge-classes";
import {
  useOrgConfig,
  usePatchOrgConfig,
  usePendingConfigKeys,
} from "./use-org-config";
import { useRoles } from "./use-roles";

/**
 * Settings › Chapter › Members and invites (cutover 3F6, #7448;
 * R15Settings): what both apps' page reads, so web's
 * `apps/web/frapp/settings/members-page.tsx` and the phone's
 * `apps/mobile/frapp/settings/members-screen.tsx` draw the same rows, in the
 * same order and words, for the same viewers.
 *
 * The page keeps no list of its own (Paul's 2:38 PM pick on R15Settings):
 * "Invited, not joined yet" opens the Directory's Invited list. Member
 * fields and the pledge classes open as views of the page (`fields`,
 * `classes`).
 */
export const MEMBERS_PAGE_WORDS = {
  /** The page's title, and the back link from its views. */
  title: "Members and invites",
  invites: "Invites",
  members: "Members",
  invited: "Invited",
  joinLink: "Join link",
  nicknames: NICKNAME_COPY.switchLabel,
  nicknamesOnFailed: "Couldn't turn nicknames on",
  nicknamesOffFailed: "Couldn't turn nicknames off",
  on: "On",
  off: "Off",
  /** The join link's one line in its control, under the switch. */
  joinLinkLine:
    "Anyone with the link joins for 7 days. Turning it off stops every join link you can see.",
  /** One live link, by its role: "As New Member · Works until Friday, December 18". */
  joinLinkRow: (role: string, until: string) => `As ${role} · ${until}`,
  /** The caller can invite into no role, so no link can be made. */
  joinLinkNoRole: "Your role can't make a join link.",
  joinLinkOnFailed: "Couldn't turn the join link on",
  joinLinkOffFailed: "Couldn't turn the join link off",
  joinLinkLoadFailed: "Couldn't load the join link",
  done: "Done",
  copyLink: "Copy link",
  linkCopied: "Link copied",
  copyLinkFailed: "Couldn't copy the link",
  defaultRole: "Role for new invites",
  noDefaultRole: PEOPLE_SETTINGS_COPY.noDefaultInviteRole,
  /** The configured role is no longer one of the chapter's. */
  defaultRoleGone: "That role is gone. Pick another.",
  rolesFailed: "Roles couldn't load, so this can't change right now.",
  defaultRoleFailed: "Couldn't change the role for new invites",
  fields: MEMBER_FIELDS_COPY.pageTitle,
  /** Under the Pledge class row while the chapter has none. */
  noClass: PEOPLE_SETTINGS_COPY.noneYet,
  configFailed: "Couldn't load these settings",
  /** A change refused while offline. */
  offline: "You're offline. Reconnect to change this.",
  orderFailed: "Couldn't save the order",
  remove: (name: string) => `Remove ${name}`,
  renameFailed: (name: string) => `Couldn't rename ${name}`,
  changeFailed: (name: string) => `Couldn't change ${name}`,
  deleteFailed: (name: string) => `Couldn't delete ${name}`,
  addFailed: (name: string) => `Couldn't add ${name}`,
  addFieldFailed: "Couldn't add the field",
  optionsFailed: "Couldn't change the options",
  saveClassFailed: (name: string) => `Couldn't save ${name}`,
  tooManyChanges: (max: number) =>
    `That is more than ${max} changes at once. Save a smaller set first.`,
  /** A class's members list, under its heading: "4 · Fraternal order". */
  membersCount: (count: number, orderTerm: string) => `${count} · ${orderTerm}`,
  removeFromClass: (name: string, className: string) =>
    `Remove ${name} from ${className}`,
  classFull: (max: number) => `This chapter has ${max}, the most it can hold.`,
  membersFailed: "Couldn't load the chapter's members, so counts are missing.",
  retry: "Try again",
} as const;

/** Which of the page's rows this viewer gets: only what they can change. */
export type MembersPageRows = {
  /** "Invited, not joined yet": `GET /v1/invites/invited` takes `members:invite`. */
  invited: boolean;
  /** "Join link": the chapter-link routes take `members:invite`. */
  joinLink: boolean;
  /** "Role for new invites" (`default-invite-role`). */
  defaultRole: boolean;
  /** "Member fields" (`member-fields`). */
  fields: boolean;
  /** "Pledge class" (`pledge-class`). */
  classes: boolean;
  /** "Members can pick nicknames" (`nicknames`, #8231). */
  nicknames: boolean;
};

/**
 * The page's rows for this viewer. The three settings are the search index's
 * entries homed on this page (`settings-search.ts`), each listed only for a
 * viewer who can change it; the two invite rows are the invite routes'
 * `members:invite` (`invite.controller.ts`), which the index has no entry
 * for. A council has no Chapter pages (`settings-pages.ts`).
 */
export function membersPageRows(ctx: SettingsPagesContext): MembersPageRows {
  const listed = new Set(
    settingsOnPage("members", ctx).map((entry) => entry.id),
  );
  const invites = !ctx.council && canAll(["members:invite"], ctx.permissions);
  return {
    invited: invites,
    joinLink: invites,
    defaultRole: listed.has("default-invite-role"),
    fields: listed.has("member-fields"),
    classes: listed.has("pledge-class"),
    nicknames: listed.has("nicknames"),
  };
}

/** The join link's links that still work: live, not expired or turned off. */
export function liveChapterLinks(
  view: ChapterLinkView | undefined,
): InviteListItem[] {
  return (view?.links ?? []).filter((link) => link.status === "pending");
}

/** The newest pledge class: the list is the chapter's own, oldest first. */
export function newestPledgeClass(
  classes: readonly PledgeClass[] | undefined,
): PledgeClass | null {
  return classes && classes.length > 0 ? classes[classes.length - 1]! : null;
}

/** A list moved one row: the row at `from` dropped onto `to`'s place. */
export function movedList<T>(
  list: readonly T[],
  from: number,
  to: number,
): T[] {
  const next = [...list];
  const [moved] = next.splice(from, 1);
  if (moved === undefined) return [...list];
  next.splice(to, 0, moved);
  return next;
}

/** The chapter's own words for a pledge class and a member's number. */
export function useClassWords(): { classTerm: string; orderTerm: string } {
  const chapter = useCurrentChapter().data;
  return useMemo(() => {
    const words = memberViewVocabulary(chapter);
    return {
      classTerm: vocab("class", words),
      orderTerm: vocab("order", words),
    };
  }, [chapter]);
}

/**
 * The join link (#3353, #5633) as one switch: on while any of the chapter's
 * links still works. On makes one at the role the API starts on (the
 * chapter's default, or the caller's own rank's member role); off turns
 * every live link off, one write each, since the API turns them off one at
 * a time. The read lists only the links the caller may see (a higher
 * officer's link isn't theirs), so off stops those, as its line says.
 * The switch stays held until the links are read again, so a second tap
 * never acts on links already gone. Needs `members:invite`.
 */
export function useJoinLink(options: { enabled: boolean }) {
  const read = useChapterLinks({ enabled: options.enabled });
  const create = useCreateChapterLink();
  const revoke = useRevokeInvite();
  const links = liveChapterLinks(read.data);
  const on = read.data === undefined ? null : links.length > 0;
  const [settling, setSettling] = useState(false);
  const turn = async (next: boolean): Promise<void> => {
    setSettling(true);
    try {
      if (next) await create.mutateAsync(undefined);
      else for (const link of links) await revoke.mutateAsync(link.id);
    } finally {
      // Whatever happened, read the links again before the switch is free.
      await read.refetch().catch(() => undefined);
      setSettling(false);
    }
  };
  return {
    read,
    links,
    on,
    /** The caller can invite into some role, so a link can be made. */
    canMake: read.data?.defaultRole != null,
    pending: settling || create.isPending || revoke.isPending,
    turn,
  };
}

/**
 * The Role for new invites picker's reading (#422): the roles an invite may
 * grant, the configured one, and whether it is gone
 * (`defaultInviteRoleChoices`).
 *
 * The list of roles the viewer may invite into is read only with
 * `members:invite`, the route's own key (#7637): without it the read is a
 * 403 every time the row draws. The picker then offers every role that isn't
 * locked, and the server's rule for the default role (never President,
 * below the setter's rank: `assertDefaultInviteRole`) refuses on save,
 * and the picker says the save failed.
 */
export function useDefaultInviteRole(
  configuredId: string | null,
  /** The viewer holds `members:invite` (`MembersPageRows.invited`). */
  mayInvite: boolean,
) {
  const rolesRead = useRoles();
  const invitable = useInvitableRoleIds({ enabled: mayInvite });
  const reading = useMemo(
    () =>
      defaultInviteRoleChoices(
        parseChapterRoles(rolesRead.data),
        configuredId,
        invitable.data,
      ),
    [rolesRead.data, configuredId, invitable.data],
  );
  return {
    ...reading,
    loading: rolesRead.isPending,
    failed: rolesRead.isError && rolesRead.data === undefined,
  };
}

/**
 * The member fields in the order the officer just dragged them, saved one
 * field at a time (the API has no whole-list order for fields, and each
 * write is its own Logs entry). A move made while one saves joins the queue
 * rather than racing it; a failure drops the queue and puts the saved order
 * back. Web's and the phone's Member fields both read it.
 */
export function useMemberFieldOrder(onFailed: () => void) {
  const read = useCustomFields();
  const update = useUpdateCustomField();
  const [pending, setPending] = useState<ChapterCustomField[] | null>(null);
  const wanted = useRef<ChapterCustomField[] | null>(null);
  const saving = useRef(false);
  const saved = read.data ?? [];
  const fields = pending ?? saved;

  const reorder = async (next: ChapterCustomField[]) => {
    setPending(next);
    wanted.current = next;
    if (saving.current) return;
    saving.current = true;
    // The sorts written so far, so a queued move is worked out against what
    // this page saved, not the list read before it.
    const sorts = new Map(saved.map((field) => [field.id, field.sort]));
    try {
      while (wanted.current) {
        const ids = wanted.current.map((field) => field.id);
        wanted.current = null;
        const patches = memberFieldSortPatches(
          ids,
          [...sorts].map(([id, sort]) => ({ id, sort })),
        );
        for (const patch of patches) {
          await update.mutateAsync({
            id: patch.id,
            body: { sort: patch.sort },
          });
          sorts.set(patch.id, patch.sort);
        }
      }
    } catch {
      wanted.current = null;
      onFailed();
    } finally {
      saving.current = false;
      setPending(null);
    }
  };

  return {
    read,
    fields,
    saving: pending !== null,
    move: (from: number, to: number) =>
      void reorder(movedList(fields, from, to)),
  };
}

/**
 * The pledge classes in the order the officer just dragged them, oldest
 * first, saved whole (`PUT /v1/pledge-classes/order`). Moves made while one
 * saves fold into one follow-up; a refused order (the list changed under
 * it) is re-read and said.
 */
export function usePledgeClassOrder(
  options: { enabled: boolean },
  onFailed: () => void,
) {
  const read = usePledgeClasses({ enabled: options.enabled });
  const reorder = useReorderPledgeClasses();
  const [pending, setPending] = useState<PledgeClass[] | null>(null);
  const wanted = useRef<PledgeClass[] | null>(null);
  const saving = useRef(false);
  const classes = pending ?? read.data ?? [];

  const save = async (next: PledgeClass[]) => {
    setPending(next);
    wanted.current = next;
    if (saving.current) return;
    saving.current = true;
    try {
      while (wanted.current) {
        const ids = wanted.current.map((entry) => entry.id);
        wanted.current = null;
        await reorder.mutateAsync(ids);
      }
    } catch {
      wanted.current = null;
      onFailed();
    } finally {
      saving.current = false;
      setPending(null);
    }
  };

  return {
    read,
    classes,
    saving: pending !== null,
    move: (from: number, to: number) => void save(movedList(classes, from, to)),
  };
}

/**
 * "Members can pick nicknames" (#8231), saved the moment it flips through
 * the audited config PATCH. Off hides every nickname without clearing one,
 * so turning it back on brings them back.
 */
export function useNicknamesSetting({
  enabled,
  tell,
}: {
  enabled: boolean;
  tell: (line: string) => void;
}) {
  const config = useOrgConfig({ enabled });
  const patch = usePatchOrgConfig();
  const pending = usePendingConfigKeys().has("nicknames_enabled");
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return {
    status:
      config.data === undefined
        ? config.isError
          ? ("error" as const)
          : ("loading" as const)
        : ("ready" as const),
    on: config.data?.nicknames_enabled !== false,
    pending,
    set: async (on: boolean): Promise<boolean> => {
      try {
        await patch.mutateAsync({ nicknames_enabled: on });
        // The roster, the cards and Profile's own row carry nicknames, so
        // they re-read: chat shows or drops them at once (#8231).
        void queryClient.invalidateQueries({
          queryKey: ["members", chapterId],
        });
        return true;
      } catch {
        tell(
          on
            ? MEMBERS_PAGE_WORDS.nicknamesOnFailed
            : MEMBERS_PAGE_WORDS.nicknamesOffFailed,
        );
        return false;
      }
    },
  };
}
