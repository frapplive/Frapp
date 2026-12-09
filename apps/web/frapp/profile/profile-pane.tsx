"use client";

import { useRef, useState, type ReactNode } from "react";
import {
  Camera,
  ChevronDown,
  Circle,
  Pencil,
  Smile,
  Trash2,
} from "lucide-react";
import {
  putSignedUpload,
  useActiveChapterId,
  useConfirmAvatar,
  useCurrentUser,
  useMemberByUserId,
  useMemberDisplayNames,
  useRemoveAvatar,
  useRequestAvatarUploadUrl,
  DIRECTORY_WORDS,
  type Directory,
} from "@repo/hooks";
import { cutChips } from "@repo/hooks/member-assignments";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  MEMBER_STATUS_HINT,
  MEMBER_STATUS_LABEL,
} from "@repo/hooks/member-status";
import {
  ADD_FOCUS,
  OWN_PROFILE_WORDS as WORDS,
  ownFacts,
  ownProfileOf,
  type OwnFact,
} from "@repo/hooks/own-profile";
import { formatPhone } from "@repo/formatting";
import {
  acceptAttribute,
  inspectUploadFile,
  MAX_UPLOAD_LABEL,
  readSignedUpload,
} from "@repo/validation";
import { downscaleImage } from "@/lib/downscale-image";
import { GiveRoleDialog } from "../directory/member-pane";
import { OWN_STATUSES, useOwnStatus } from "../shell/own-status";
import { Chip } from "../ui/chip";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { Menu, type MenuEntry } from "../ui/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group } from "../ui/row";
import { LinkButton } from "../ui/section-header";
import { EmptyLine, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import { cn } from "../ui/cn";
import { EditProfile, useHasOwnProfileDraft } from "./edit-profile";
import { StatusDialog } from "./status-dialog";

/**
 * Your own Profile (#6454 step 3D5, #7437; R9bBeside, R9bStatus, R9bEdit,
 * R15Profile's photo menu): your member page, opened beside the Directory
 * at `/profile`, where anyone else's opens at `/members?member=<id>`.
 *
 * Your face, your name, your class, and your status under your name, which
 * opens Set status (Online, Idle, Do Not Disturb, Invisible, and your own
 * line with when it clears). No Edit button sits on the page: Edit profile,
 * Set a status and Change photo are behind "..." (Paul, 2026-11-30, 10:48 AM).
 * About holds your bio, your roles (three, then "N more") and your facts as
 * plain lines, where a fact you haven't given reads Add in its own place and
 * opens Edit profile on that field (R9bPhones' new member).
 *
 * Edit profile opens in this same pane (R9bEdit): `edit-profile.tsx`.
 */
export function ProfilePane({
  dir,
  onClose,
  back,
}: {
  dir: Directory;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
}) {
  const me = useCurrentUser();
  const profile = ownProfileOf(me.data);
  const member = useMemberByUserId(profile?.id ?? "").data;
  // A draft kept from an earlier visit opens Edit again (R9bDraft).
  const draftWaiting = useHasOwnProfileDraft();
  const [editing, setEditing] = useState<{ focus: string | null } | null>(() =>
    draftWaiting ? { focus: null } : null,
  );
  const [asking, setAsking] = useState<"status" | "role" | null>(null);
  const photo = usePhotoChange();

  if (!profile) {
    return (
      <Pane width={back ? "fill" : "side"}>
        <PaneHeader
          title={WORDS.title}
          compact
          back={back}
          onClose={back ? undefined : onClose}
        />
        <PaneBody>
          {me.isError ? (
            <EmptyLine>{WORDS.loadFailed}</EmptyLine>
          ) : (
            <Skeleton label={WORDS.loading}>
              <SkeletonRow lead="person" />
              <SkeletonRow lead="none" />
            </Skeleton>
          )}
        </PaneBody>
      </Pane>
    );
  }

  const name = profile.displayName ?? "";
  const roleIds = member?.role_ids ?? [];
  const canAddRole = dir.can.giveRole && dir.givableRoles.length > 0;
  const addRole = canAddRole && member ? () => setAsking("role") : undefined;

  if (editing) {
    return (
      <>
        <EditProfile
          profile={profile}
          alumnus={member?.is_alumni === true}
          heldRoles={dir.heldRolesOf(roleIds)}
          focus={editing.focus}
          photo={photo}
          onAddRole={addRole}
          onClose={() => setEditing(null)}
          width={back ? "fill" : "side"}
        />
        {member ? (
          <GiveRoleDialog
            open={asking === "role"}
            onOpenChange={(open) => setAsking(open ? "role" : null)}
            memberId={member.id}
            name={name}
            dir={dir}
            held={roleIds}
          />
        ) : null}
      </>
    );
  }

  const more: MenuEntry[] = [
    {
      label: WORDS.editProfile,
      icon: <Pencil />,
      onSelect: () => setEditing({ focus: null }),
    },
    {
      label: WORDS.setStatus,
      icon: <Smile />,
      onSelect: () => setAsking("status"),
    },
    photo.entry(Boolean(profile.photoUrl)),
  ];

  return (
    <Pane width={back ? "fill" : "side"}>
      <PaneHeader
        title={WORDS.title}
        compact
        back={back}
        more={more}
        onClose={back ? undefined : onClose}
      />
      <PaneBody>
        <div className="fr:flex fr:flex-col fr:gap-5">
          <Header
            name={name}
            userId={profile.id}
            photoUrl={profile.photoUrl}
            line={dir.classNameOf(member?.pledge_class_id ?? null)}
            onCustom={() => setAsking("status")}
          />
          <About
            bio={profile.bio}
            facts={ownFacts({
              profile: {
                ...profile,
                isAlumni: member?.is_alumni === true,
                orderNumber: member?.order_number ?? null,
              },
              phoneShown: formatPhone(profile.phone),
              className: dir.classNameOf(member?.pledge_class_id ?? null),
              classWord: dir.classWord,
              graduatingWord: DIRECTORY_WORDS.graduating,
            })}
            roles={dir.heldRolesOf(roleIds)}
            onAdd={(focus) => setEditing({ focus })}
            onAddRole={addRole}
          />
        </div>
      </PaneBody>
      {photo.input}
      <StatusDialog
        open={asking === "status"}
        onOpenChange={(open) => setAsking(open ? "status" : null)}
      />
      {member ? (
        <GiveRoleDialog
          open={asking === "role"}
          onOpenChange={(open) => setAsking(open ? "role" : null)}
          memberId={member.id}
          name={name}
          dir={dir}
          held={roleIds}
        />
      ) : null}
    </Pane>
  );
}

/** Your face, name and class, and your status under your name (R9bStatus). */
function Header({
  name,
  userId,
  photoUrl,
  line,
  onCustom,
}: {
  name: string;
  userId: string;
  photoUrl: string | null;
  line: string | null;
  onCustom: () => void;
}) {
  const faces = useMemberDisplayNames();
  const own = useOwnStatus();
  const entries: MenuEntry[] = [
    ...OWN_STATUSES.map((option) => ({
      label: MEMBER_STATUS_LABEL[option],
      detail: MEMBER_STATUS_HINT[option],
      icon: <Circle aria-hidden="true" />,
      checked: option === own.status,
      onSelect: () => own.setStatus(option),
    })),
    "separator",
    {
      label: WORDS.customStatus,
      icon: <Pencil aria-hidden="true" />,
      onSelect: onCustom,
    },
  ];
  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <Face
        size="large"
        name={name}
        src={photoUrl ?? faces.avatarFor(userId)}
        tint={faces.avatarTintFor(userId)}
        away={own.away}
      />
      <div className="fr:min-w-0">
        <h2 className="fr:m-0 fr:truncate fr:text-display">{name}</h2>
        {line ? (
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">{line}</p>
        ) : null}
      </div>
      {own.status ? (
        <div>
          <Menu
            label={WORDS.status}
            align="start"
            entries={entries}
            trigger={
              <button
                type="button"
                aria-label={`${WORDS.status}: ${own.line}`}
                className={cn(
                  "fr:inline-flex fr:h-control-small fr:max-w-full fr:cursor-pointer fr:items-center fr:gap-1.5 fr:rounded-full fr:border fr:border-line fr:bg-transparent fr:px-3 fr:text-meta fr:text-text fr:hover:bg-fill-hover",
                  FOCUS_CLASS,
                )}
              >
                <span className="fr:truncate">{own.line}</span>
                <ChevronDown
                  aria-hidden="true"
                  className="fr:size-icon-small fr:shrink-0"
                />
              </button>
            }
          />
        </div>
      ) : null}
    </div>
  );
}

/** Bio, roles, then your facts as plain lines, a missing one reading Add. */
function About({
  bio,
  facts,
  roles,
  onAdd,
  onAddRole,
}: {
  bio: string | null;
  facts: readonly OwnFact[];
  roles: readonly { id: string; name: string }[];
  onAdd: (focus: string | null) => void;
  onAddRole?: () => void;
}) {
  const [rolesOpen, setRolesOpen] = useState(false);
  const cut = cutChips(roles, rolesOpen);
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      {bio?.trim() ? (
        <p className="fr:m-0 fr:whitespace-pre-line fr:text-body fr:text-text">
          {bio.trim()}
        </p>
      ) : (
        <LinkButton
          size="meta"
          className="fr:self-start"
          onClick={() => onAdd("bio")}
        >
          {WORDS.noBio}
        </LinkButton>
      )}

      {roles.length > 0 || onAddRole ? (
        <section
          className="fr:flex fr:flex-col fr:gap-2"
          aria-label={WORDS.roles}
        >
          <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-1.5">
            {cut.shown.map((role) => (
              <Chip key={role.id}>{role.name}</Chip>
            ))}
            {cut.toggle ? (
              <LinkButton
                size="meta"
                aria-expanded={!cut.toggle.expands}
                onClick={() => setRolesOpen(cut.toggle!.expands)}
              >
                {cut.toggle.expands
                  ? WORDS.moreRoles(cut.hidden)
                  : WORDS.fewerRoles}
              </LinkButton>
            ) : null}
            {onAddRole ? (
              <Chip tone="on" onPress={onAddRole}>
                {WORDS.addRole}
              </Chip>
            ) : null}
          </div>
        </section>
      ) : null}

      <Group aria-label={WORDS.about}>
        {facts.map((fact) => (
          <FactLine key={fact.key} fact={fact} onAdd={onAdd} />
        ))}
      </Group>
    </div>
  );
}

function FactLine({
  fact,
  onAdd,
}: {
  fact: OwnFact;
  onAdd: (focus: string | null) => void;
}) {
  let value: ReactNode;
  if (fact.value === null) {
    value = (
      <LinkButton size="meta" onClick={() => onAdd(ADD_FOCUS[fact.key])}>
        {WORDS.add}
      </LinkButton>
    );
  } else {
    value = (
      <span className="fr:text-body fr:text-text">
        {fact.value}
        {fact.note ? (
          <span className="fr:text-text-muted"> · {fact.note}</span>
        ) : null}
      </span>
    );
  }
  return (
    <div
      role="listitem"
      className="fr:flex fr:min-h-row fr:flex-col fr:justify-center fr:px-control-inset fr:py-2"
    >
      <span className="fr:text-meta fr:text-text-muted">{fact.label}</span>
      {value}
    </div>
  );
}

/**
 * Change photo (R15Profile's photo menu): upload, and remove when you have
 * one. The same three wire steps as every signed upload (mint, PUT,
 * confirm), the type and size checked first so a wrong file costs no
 * request, and the image stored at 512 because every face draws it smaller
 * (#2912). The photo lands under the active chapter, the folder a chapter
 * departure purges (#711), so with no chapter there is nowhere to put it.
 */
export function usePhotoChange() {
  const chapterId = useActiveChapterId();
  const requestUrl = useRequestAvatarUploadUrl();
  const confirm = useConfirmAvatar();
  const remove = useRemoveAvatar();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  const upload = async (file: File) => {
    const inspected = inspectUploadFile("image", file);
    if (!inspected.ok) {
      toast({
        line:
          inspected.reason === "size"
            ? `${WORDS.photoTooLarge}. Choose an image up to ${MAX_UPLOAD_LABEL}.`
            : `${WORDS.photoWrongType}. Choose a JPG, PNG, GIF or WebP image.`,
      });
      return;
    }
    setBusy(true);
    try {
      const image = await downscaleImage(
        { body: file, filename: file.name, contentType: inspected.contentType },
        { keepAlpha: false },
      );
      const ticket = await requestUrl.mutateAsync({
        filename: image.filename,
        content_type: image.contentType,
        size_bytes: image.body.size,
      });
      const { signedUrl, storagePath } = readSignedUpload(ticket);
      await putSignedUpload({
        signedUrl,
        body: image.body,
        contentType: image.contentType,
      });
      await confirm.mutateAsync(storagePath);
      toast({ line: WORDS.photoUpdated });
    } catch (error) {
      toast({ line: `${WORDS.photoFailed}. ${errorCopy(error)}` });
    } finally {
      setBusy(false);
    }
  };

  const pick = () => {
    if (!chapterId) {
      toast({ line: WORDS.photoNeedsChapter });
      return;
    }
    inputRef.current?.click();
  };

  const drop = () => {
    setBusy(true);
    remove.mutate(undefined, {
      onSuccess: () => toast({ line: WORDS.photoRemoved }),
      onError: (error) =>
        toast({ line: `${WORDS.photoFailed}. ${errorCopy(error)}` }),
      onSettled: () => setBusy(false),
    });
  };

  return {
    busy,
    pick,
    /** "..." holds Change photo, a short list of upload and, with a photo, remove. */
    entry: (hasPhoto: boolean): MenuEntry =>
      hasPhoto
        ? {
            label: WORDS.changePhoto,
            icon: <Camera />,
            disabled: busy,
            onSelect: () => undefined,
            submenu: [
              { label: WORDS.uploadPhoto, icon: <Camera />, onSelect: pick },
              {
                label: WORDS.removePhoto,
                icon: <Trash2 />,
                danger: true,
                onSelect: drop,
              },
            ],
          }
        : {
            label: WORDS.changePhoto,
            icon: <Camera />,
            disabled: busy,
            onSelect: pick,
          },
    input: (
      <input
        ref={inputRef}
        type="file"
        hidden
        accept={acceptAttribute("image")}
        aria-label={WORDS.uploadPhoto}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }}
      />
    ),
  };
}

export type PhotoChange = ReturnType<typeof usePhotoChange>;
