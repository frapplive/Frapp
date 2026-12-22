"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useChannels,
  useConfirmDiscordUploads,
  useCreateDiscordImport,
  useDiscordConnection,
  useDiscordImportFiles,
  useDiscoverDiscordChannels,
  useMyPermissions,
  useRequestDiscordUploadUrls,
  useRoles,
  useSetDiscordChannelMapping,
  useSetDiscordRoleMapping,
  useSetDiscoveredChannelMapping,
  useNow,
  useStartDiscordImport,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import {
  choiceIsReadOnly,
  isChapterChannel,
  mappingIssues,
  restageChoices,
  withMergeDefaults,
  type ChannelChoice,
  type ExistingChannel,
} from "@repo/hooks/discord-import/mapping-issues";
import {
  defaultRoleChoice,
  privateReads,
  roleIssues,
  sameAsDiscordReaders,
  type FrappRole,
  type MatchKind,
  type RoleChoice,
} from "@repo/hooks/discord-import/role-matching";
import {
  NO_SIDEBAR_GROUPS,
  keptSidebarGroups,
  sidebarGroupFor,
  type SidebarGroups,
} from "@repo/hooks/discord-import/sidebar-groups";
import type {
  ImportSource,
  StagedChannel,
  StagedExport,
} from "@repo/hooks/discord-import/staged";
import { useBotUsable } from "@repo/hooks/discord-import/use-bot-usable";
import { parseBareDateLocalMidnight } from "@repo/formatting";
import { can, ROLE_NAME_MAX_LENGTH } from "@repo/validation";
import { DISCORD_ROUTES_WRITE_FOR_MEMBERS } from "@/lib/discord-error-copy";
import { asArray } from "@/lib/as-array";
import { Button } from "../../ui/button";
import { Group, Row } from "../../ui/row";
import { EmptyLine } from "../../ui/states";
import { errorToast } from "../../ui/toast";
import { ChannelMappingStep } from "./channels-step";
import { ConnectStep } from "./connect-step";
import { ConsentStep } from "./consent-step";
import {
  ReviewStep,
  discordCreatedAt,
  presetCutoff,
  type CutoffPreset,
} from "./review-step";
import { RoleMappingStep, type RoleStepLock } from "./roles-step";
import { SourceStep } from "./source-step";
import { UploadStep } from "./upload-step";

/**
 * The Discord import wizard in the new look (3H step 5, #7697; the sheet's
 * P3HDiscord and P3HDiscordChannels). One step at a time, its name and
 * place in the header's line, Continue as the one main action, greyed with
 * its reason while something needs an answer. The state is today's
 * (`components/discord-import/import-wizard.tsx`), step for step:
 *
 * - Two ways in, one wizard: `connect` (Frapp's bot reads the server) or
 *   `upload` (a DiscordChatExporter export). The upload is a choice offered
 *   every time, not a fallback.
 * - `connect` sits before `consent` on the bot path: creating a bot import
 *   resolves the chapter's server, so the API refuses one before it is
 *   connected. Leaving `consent` mints the import on both paths.
 * - `roles` sits before `channels` (#2818): a private channel defaults to
 *   "Same as Discord", which the API resolves through the saved roles.
 */
export type WizardStep =
  "source" | "connect" | "consent" | "upload" | "channels" | "roles" | "review";

const STEP_ORDERS: Record<ImportSource, WizardStep[]> = {
  bot: ["source", "connect", "consent", "roles", "channels", "review"],
  upload: ["source", "consent", "upload", "channels", "review"],
};

export const STEP_LABELS: Record<WizardStep, string> = {
  source: "Choose how",
  connect: "Connect Discord",
  consent: "Tell your chapter",
  upload: "Upload the export",
  channels: "Map the channels",
  roles: "Map the roles",
  review: "Review and import",
};

/** Why each step's Continue waits: its hover word, a name not a rule. */
export const WIZARD_WAITS = {
  source: "Import method needed",
  botUnavailable: "Discord connect unavailable",
  consent: "Chapter not told yet",
  reading: "Reading your server…",
  upload: "Export not uploaded",
  uploadFailed: "Some files didn't upload",
  roles: "Loading your roles…",
  rolesToFix: (count: number) =>
    count === 1 ? "1 role to fix" : `${count} roles to fix`,
  channelsToFix: (count: number) =>
    count === 1 ? "1 channel to fix" : `${count} channels to fix`,
  checkingChannels: "Checking channel names",
  channelsUnread: "Channels didn't load",
  date: "Date needed",
} as const;

/** Continue's hover word on Map the channels: a count, never the issue's text. */
function channelsWait(
  issues: readonly { channelId: string | null; retry?: () => void }[],
): string | null {
  const own = issues.filter((issue) => issue.channelId !== null).length;
  if (own > 0) return WIZARD_WAITS.channelsToFix(own);
  const shared = issues[0];
  if (!shared) return null;
  return shared.retry
    ? WIZARD_WAITS.channelsUnread
    : WIZARD_WAITS.checkingChannels;
}

export function ImportWizard({
  onStarted,
  onCancel,
  initialSource = null,
  initialStep = "source",
  handshake = null,
}: {
  onStarted: (importId: string) => void;
  onCancel: () => void;
  /** Preselected when the browser returns from Discord's consent screen. */
  initialSource?: ImportSource | null;
  initialStep?: WizardStep;
  /** The callback's one-time confirmation token, when returning from Discord. */
  handshake?: string | null;
}) {
  const [source, setSource] = useState<ImportSource | null>(initialSource);
  const [step, setStep] = useState<WizardStep>(initialStep);
  // One-time: held back once the connect step sends it. That step unmounts
  // on Back, and the one Continue mounts again would confirm a spent token,
  // which the API refuses. Handed back if the confirm failed before the
  // server spent it.
  const [unspentHandshake, setUnspentHandshake] = useState(handshake);
  // Why the confirm was refused, kept here with the token: the step
  // unmounts on Back, and a refused token is not sent again to show it.
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [botAccessGiven, setBotAccessGiven] = useState(false);
  const [importId, setImportId] = useState<string | null>(null);
  const [staged, setStaged] = useState<StagedExport | null>(null);
  const [scanWarnings, setScanWarnings] = useState<string[]>([]);
  // The scan's "Frapp cannot read N channel(s)" line says what the channel
  // step's own unreadable list already shows, so it is not said twice. The
  // text is the API's (`discord-bot-gateway.service.ts`).
  const visibleScanWarnings = scanWarnings.filter(
    (warning) => !warning.startsWith("Frapp cannot read "),
  );
  const [sidebarGroups, setSidebarGroups] =
    useState<SidebarGroups>(NO_SIDEBAR_GROUPS);
  const [channelChoices, setChannelChoices] = useState<
    Record<string, ChannelChoice>
  >({});
  // Only the roles the admin changed; the rest read their default.
  const [roleEdits, setRoleEdits] = useState<Record<string, RoleChoice>>({});
  // A bot import's date cutoff (#2858), as the date field holds it, and the
  // choice that set it.
  const [messagesSince, setMessagesSince] = useState("");
  const [cutoffPreset, setCutoffPreset] = useState<CutoffPreset>("all");

  const botUsable = useBotUsable();
  // The connected server's id, which dates the server for the cutoff's hint.
  const botConnection = useDiscordConnection();
  const createImport = useCreateDiscordImport();
  const requestUrls = useRequestDiscordUploadUrls();
  const confirmUploads = useConfirmDiscordUploads();
  const discoverChannels = useDiscoverDiscordChannels();
  const setChannelMapping = useSetDiscordChannelMapping();
  const setDiscoveredMapping = useSetDiscoveredChannelMapping();
  const setRoleMapping = useSetDiscordRoleMapping();
  const frappRolesQuery = useRoles();
  const myPermissions = useMyPermissions();
  const startImport = useStartDiscordImport();
  // Drives a resumed upload: anything the manifest already records as
  // landed is not sent again when the admin picks the folder again.
  const importFiles = useDiscordImportFiles(importId, {
    enabled: step === "upload",
  });
  const alreadyUploaded = useMemo(
    () =>
      new Set(
        (
          (importFiles.data ?? []) as {
            relative_path: string;
            uploaded_at: string | null;
          }[]
        )
          .filter((file) => file.uploaded_at !== null)
          .map((file) => file.relative_path),
      ),
    [importFiles.data],
  );

  const stepOrder = STEP_ORDERS[source ?? "upload"];
  const stepIndex = Math.max(stepOrder.indexOf(step), 0);

  function goBack() {
    const previous = stepOrder[stepIndex - 1];
    if (previous) setStep(previous);
  }

  function failed(error: unknown, fallback: string) {
    errorToast({
      line: failureLine(error, fallback, DISCORD_ROUTES_WRITE_FOR_MEMBERS),
      track: "import-wizard: error copy",
    });
  }

  const existingChannels = useChannels();
  // Null until loaded once: a merge default (#2856) needs the channels it
  // could merge into.
  const existingList = useMemo<ExistingChannel[] | null>(
    () =>
      existingChannels.data === undefined
        ? null
        : asArray<ExistingChannel>(existingChannels.data).map(
            ({ id, name, type, archived_at, is_audit_log }) => ({
              id,
              name,
              type,
              archived_at,
              is_audit_log,
            }),
          ),
    [existingChannels.data],
  );
  // Set when a channel set was staged before the Frapp channels loaded, so
  // their merge defaults are applied once, when they do.
  const mergeDefaultsPending = useRef(false);

  /**
   * Stage a channel set, every channel at its default answer. On a second
   * scan or a resumed upload a choice survives only while the facts it was
   * made under still hold (`restageChoices`).
   */
  const stage = useCallback(
    (next: StagedExport) => {
      const previousChannels = staged?.channels ?? [];
      setChannelChoices((previous) =>
        restageChoices(
          previousChannels,
          previous,
          next.channels,
          existingList ?? [],
        ),
      );
      mergeDefaultsPending.current = existingList === null;
      setStaged(next);
    },
    [staged, existingList],
  );

  useEffect(() => {
    if (!staged || existingList === null || !mergeDefaultsPending.current) {
      return;
    }
    mergeDefaultsPending.current = false;
    setChannelChoices((previous) =>
      withMergeDefaults(staged.channels, previous, existingList),
    );
  }, [staged, existingList]);

  /** Scan the connected server and stage what it found. */
  const scan = useCallback(
    async (id: string) => {
      const discovery = await discoverChannels.mutateAsync({ id });
      setScanWarnings(discovery.warnings ?? []);
      const found = discovery.channels ?? [];
      // A private thread's messages land wherever its parent goes, so the
      // parent is asked about as if it were private.
      const privateThreads = new Map<string, number>();
      const threads = new Map<string, number>();
      for (const channel of found) {
        const parent = channel.parent_discord_channel_id;
        if (parent === null) continue;
        threads.set(parent, (threads.get(parent) ?? 0) + 1);
        if (channel.private_in_discord !== true) continue;
        privateThreads.set(parent, (privateThreads.get(parent) ?? 0) + 1);
      }
      stage({
        guildName: null,
        // Threads aren't listed: each follows its parent server-side.
        channels: found
          .filter((channel) => channel.parent_discord_channel_id === null)
          .map((channel) => ({
            channelId: channel.discord_channel_id,
            channelName: channel.discord_channel_name,
            category: channel.discord_category,
            readable: channel.readable ?? null,
            privateInDiscord: channel.private_in_discord ?? null,
            privateThreads: privateThreads.get(channel.discord_channel_id) ?? 0,
            readerRoleIds: channel.discord_reader_role_ids ?? null,
            readOnlyInDiscord: channel.read_only_in_discord ?? null,
            threads: threads.get(channel.discord_channel_id) ?? 0,
            categoryPosition: channel.discord_category_position ?? null,
          })),
        roles: (discovery.roles ?? []).map((role) => ({
          roleId: role.discord_role_id,
          roleName: role.discord_role_name,
        })),
        exportCount: 0,
        mediaCount: 0,
        resumedCount: 0,
        pendingUploads: 0,
      });
    },
    [discoverChannels, stage],
  );

  async function rescan() {
    if (!importId) return;
    try {
      await scan(importId);
    } catch (error) {
      failed(error, "Could not scan the server again.");
    }
  }

  /**
   * Creating the import stamps the acknowledgement, so it happens on
   * leaving the consent step: no import exists without it. On the bot path
   * the same press scans the server. The import this step already created
   * is reused, so a scan that fails and is retried doesn't mint another.
   */
  async function beginImport() {
    if (!acknowledged || !source) return;
    try {
      const createdId =
        importId ??
        (
          await createImport.mutateAsync({
            consent_acknowledged: true,
            source,
          })
        )?.id;
      if (!createdId) throw new Error("The API did not return an import id.");
      setImportId(createdId);
      if (source === "upload") {
        setStep("upload");
        return;
      }
      await scan(createdId);
      setStep("roles");
    } catch (error) {
      failed(error, "Could not start the import.");
    }
  }

  const frappRoles = useMemo<FrappRole[]>(
    () =>
      asArray<{ id?: unknown; name?: unknown; system_key?: unknown }>(
        frappRolesQuery.data,
      ).flatMap((role) =>
        typeof role.id === "string" && typeof role.name === "string"
          ? [
              {
                id: role.id,
                name: role.name,
                system_key:
                  typeof role.system_key === "string" ? role.system_key : null,
              },
            ]
          : [],
      ),
    [frappRolesQuery.data],
  );
  // Mapping a role needs the permission and the chapter's roles. Without
  // either, every role stays on Skip and the step says why: an all-Skip
  // mapping is still valid. Each "couldn't load" lock applies only when
  // there is no answer at all (a failed refetch keeps its last data).
  const holdsRolesManage = can("roles:manage", myPermissions.data?.permissions);
  const rolesLock: RoleStepLock | null =
    myPermissions.data === undefined && myPermissions.isError
      ? { reason: "unavailable", retry: () => void myPermissions.refetch() }
      : myPermissions.data !== undefined && !holdsRolesManage
        ? { reason: "permission" }
        : frappRolesQuery.data === undefined && frappRolesQuery.isError
          ? {
              reason: "unavailable",
              retry: () => void frappRolesQuery.refetch(),
            }
          : null;
  // One predicate for what the step shows and what it saves.
  const canManageRoles =
    rolesLock === null &&
    holdsRolesManage &&
    frappRolesQuery.data !== undefined;
  const readsPrivate = useMemo(
    () => privateReads(staged?.channels ?? []),
    [staged],
  );
  const { roleChoices, roleMatches } = useMemo(() => {
    const choices: Record<string, RoleChoice> = {};
    const matches: Record<string, MatchKind> = {};
    for (const role of staged?.roles ?? []) {
      const edited = canManageRoles ? roleEdits[role.roleId] : undefined;
      if (edited) {
        choices[role.roleId] = edited;
        matches[role.roleId] = null;
        continue;
      }
      const fallback = defaultRoleChoice(role, frappRoles, canManageRoles);
      choices[role.roleId] = fallback.choice;
      matches[role.roleId] = fallback.kind;
    }
    return { roleChoices: choices, roleMatches: matches };
  }, [staged, roleEdits, frappRoles, canManageRoles]);
  // What each role matched before any edit, which keeps it in its pile on
  // the role step while it is being changed.
  const startingRoleMatches = useMemo(() => {
    const matches: Record<string, MatchKind> = {};
    for (const role of staged?.roles ?? []) {
      matches[role.roleId] = defaultRoleChoice(
        role,
        frappRoles,
        canManageRoles,
      ).kind;
    }
    return matches;
  }, [staged, frappRoles, canManageRoles]);
  const roleProblems = useMemo(
    () =>
      roleIssues(
        staged?.roles ?? [],
        roleChoices,
        frappRoles,
        ROLE_NAME_MAX_LENGTH,
      ),
    [staged, roleChoices, frappRoles],
  );
  // Defaults are only right once it's settled whether roles can be mapped.
  const rolesLoaded = rolesLock !== null || canManageRoles;
  const readersOf = useCallback(
    (channel: StagedChannel) =>
      sameAsDiscordReaders(
        channel,
        staged?.roles ?? [],
        roleChoices,
        frappRoles,
      ),
    [staged, roleChoices, frappRoles],
  );

  // One list decides both whether Continue waits and what the step shows,
  // so the step is never held for a reason it doesn't state. Until the
  // existing channels have loaded once, a name clash can't be ruled out.
  // Retried in place, never by reloading: the wizard's answers live here.
  const refetchChannels = existingChannels.refetch;
  const channelIssues = useMemo(() => {
    if (!staged) return [];
    const issues = mappingIssues(
      staged.channels,
      channelChoices,
      asArray<ExistingChannel>(existingChannels.data)
        .filter(isChapterChannel)
        .map((channel) => channel.name),
      readersOf,
      sidebarGroups,
    );
    if (existingChannels.data === undefined) {
      issues.unshift(
        existingChannels.isError
          ? {
              channelId: null,
              message:
                "Frapp could not load your existing channels to check the new names against.",
              retry: () => void refetchChannels(),
            }
          : {
              channelId: null,
              message: "Checking the new names against your existing channels…",
            },
      );
    }
    return issues;
  }, [
    staged,
    channelChoices,
    existingChannels.data,
    existingChannels.isError,
    refetchChannels,
    readersOf,
    sidebarGroups,
  ]);

  // The chosen day starts at the viewer's own midnight, sent as that
  // instant. Only a bot import has a cutoff.
  const now = useNow();
  const cutoff = useMemo((): { at: string | null; problem: string | null } => {
    if (source !== "bot") return { at: null, problem: null };
    if (!messagesSince) {
      // "Pick a date" with none picked would quietly import everything.
      return cutoffPreset === "date"
        ? { at: null, problem: "Pick a date, or choose Everything." }
        : { at: null, problem: null };
    }
    const at = parseBareDateLocalMidnight(messagesSince);
    if (!at) {
      return { at: null, problem: "Pick a date, or choose Everything." };
    }
    if (at.getTime() > now) {
      return {
        at: null,
        problem: "Pick a date in the past, or choose Everything.",
      };
    }
    return { at: at.toISOString(), problem: null };
  }, [source, messagesSince, cutoffPreset, now]);

  /**
   * Save the role step's answers. "Same as Discord" is resolved through the
   * saved mapping, so it is saved on leaving the role step and again just
   * before the channels: a second scan can change who could read what.
   */
  async function saveRoles() {
    if (!importId || !staged) return;
    await setRoleMapping.mutateAsync({
      id: importId,
      roles: staged.roles.map((role) => {
        const choice = roleChoices[role.roleId] ?? { action: "ignore" };
        return {
          discord_role_id: role.roleId,
          discord_role_name: role.roleName,
          action: choice.action,
          frapp_role_id:
            choice.action === "existing" ? choice.roleId : undefined,
          new_role_name:
            choice.action === "new" ? choice.name.trim() : undefined,
        };
      }),
    });
  }

  async function submitRoles() {
    try {
      await saveRoles();
      setStep("channels");
    } catch (error) {
      failed(error, "Could not save the role mapping.");
    }
  }

  async function submitMappings() {
    if (!importId || !staged || !source) return;
    const channels = staged.channels.map((channel) => {
      const choice = channelChoices[channel.channelId] ?? {
        action: "skip" as const,
      };
      return {
        discord_channel_id: channel.channelId,
        discord_channel_name: channel.channelName,
        discord_category: channel.category ?? undefined,
        mapping_action: choice.action,
        target_channel_id: choice.targetChannelId ?? undefined,
        new_channel_name: choice.newName?.trim() || undefined,
        new_channel_is_read_only: choiceIsReadOnly(channel, choice),
        // Only a new channel has a visibility; "Same as Discord" sends no
        // permissions, which the API works out from the saved roles.
        new_channel_visibility:
          choice.action === "create_new" ? choice.visibility : undefined,
        new_channel_required_permissions:
          choice.action === "create_new" && choice.visibility === "restricted"
            ? (choice.requiredPermissions ?? [])
            : undefined,
        // Only a new channel goes into a group; a merge stays where it is.
        new_channel_group:
          sidebarGroupFor(channel, choice, sidebarGroups) ?? undefined,
        message_count: 0,
      };
    });
    try {
      // The upload path creates the channel set from what the browser
      // read; the bot path answers the set the server discovered.
      if (source === "bot") {
        await saveRoles();
        await setDiscoveredMapping.mutateAsync({ id: importId, channels });
      } else {
        await setChannelMapping.mutateAsync({ id: importId, channels });
      }
      setStep("review");
    } catch (error) {
      failed(error, "Could not save the channel mapping.");
    }
  }

  async function submitStart() {
    if (!importId || cutoff.problem) return;
    try {
      await startImport.mutateAsync({
        id: importId,
        ...(cutoff.at ? { messagesAfter: cutoff.at } : {}),
      });
      onStarted(importId);
    } catch (error) {
      failed(error, "Could not start the import.");
    }
  }

  const mappingPending =
    setChannelMapping.isPending ||
    setDiscoveredMapping.isPending ||
    setRoleMapping.isPending;

  // The step's one forward action: its words, why it waits, and whether
  // its work is in flight. The connect step has its own: it can't go on
  // until Discord has answered.
  const forward: {
    label: string;
    unmet: string | null;
    pending: boolean;
  } | null =
    step === "source"
      ? {
          label: "Continue",
          // `source` survives the bot greying out: one who picked it and
          // came back after the API withdrew it isn't sent to a connect
          // that can't work.
          unmet: !source
            ? WIZARD_WAITS.source
            : source === "bot" && !botUsable
              ? WIZARD_WAITS.botUnavailable
              : null,
          pending: false,
        }
      : step === "consent"
        ? {
            label: discoverChannels.isPending
              ? WIZARD_WAITS.reading
              : "Continue",
            unmet: acknowledged ? null : WIZARD_WAITS.consent,
            pending: createImport.isPending || discoverChannels.isPending,
          }
        : step === "upload"
          ? {
              label: "Continue",
              unmet: !staged
                ? WIZARD_WAITS.upload
                : // Staged once the run ends, so a count left is files
                  // that failed or were never sent, not ones in flight.
                  staged.pendingUploads > 0
                  ? WIZARD_WAITS.uploadFailed
                  : null,
              pending: false,
            }
          : step === "roles"
            ? {
                label: "Continue",
                unmet: !rolesLoaded
                  ? WIZARD_WAITS.roles
                  : roleProblems.length > 0
                    ? WIZARD_WAITS.rolesToFix(roleProblems.length)
                    : null,
                pending: setRoleMapping.isPending,
              }
            : step === "channels"
              ? {
                  label: "Continue",
                  unmet: !staged
                    ? WIZARD_WAITS.upload
                    : channelsWait(channelIssues),
                  pending: mappingPending,
                }
              : step === "review"
                ? {
                    label: "Start import",
                    unmet: cutoff.problem ? WIZARD_WAITS.date : null,
                    pending: startImport.isPending,
                  }
                : null;

  function advance() {
    if (step === "source") setStep(source === "bot" ? "connect" : "consent");
    else if (step === "consent") void beginImport();
    else if (step === "upload") setStep("channels");
    else if (step === "roles") void submitRoles();
    else if (step === "channels") void submitMappings();
    else if (step === "review") void submitStart();
  }

  return (
    <div className="fr:flex fr:flex-col fr:gap-4" data-wizard-step={step}>
      <div className="fr:flex fr:items-center fr:justify-between fr:gap-3">
        <div className="fr:flex fr:min-w-0 fr:flex-col">
          <h3 className="fr:m-0 fr:text-title fr:text-text">
            {STEP_LABELS[step]}
          </h3>
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {`Step ${stepIndex + 1} of ${stepOrder.length}`}
          </p>
        </div>
        <div className="fr:flex fr:shrink-0 fr:items-center fr:gap-2">
          {step === "source" ? (
            <Button onClick={onCancel}>Cancel</Button>
          ) : (
            <Button onClick={goBack}>Back</Button>
          )}
          {forward ? (
            <Button
              track="import-wizard: forward label"
              variant="main"
              unmet={forward.unmet}
              pending={forward.pending}
              onClick={advance}
            >
              {forward.label}
            </Button>
          ) : null}
        </div>
      </div>

      {step === "source" ? (
        <SourceStep
          value={source}
          onChange={setSource}
          botAvailable={botUsable}
        />
      ) : null}

      {step === "connect" ? (
        <ConnectStep
          handshake={unspentHandshake}
          onHandshakeSpent={(spent) =>
            setUnspentHandshake(spent ? null : handshake)
          }
          confirmError={confirmError}
          onConfirmErrorChange={setConfirmError}
          accessGiven={botAccessGiven}
          onAccessGivenChange={setBotAccessGiven}
          onConnected={() => setStep("consent")}
        />
      ) : null}

      {step === "consent" ? (
        <ConsentStep acknowledged={acknowledged} onChange={setAcknowledged} />
      ) : null}

      {step === "upload" && importId ? (
        <UploadStep
          importId={importId}
          alreadyUploaded={alreadyUploaded}
          requestUrls={requestUrls}
          confirmUploads={confirmUploads}
          onStaged={stage}
        />
      ) : null}

      {step === "roles" && staged ? (
        rolesLoaded ? (
          <RoleMappingStep
            roles={staged.roles}
            choices={roleChoices}
            matches={roleMatches}
            startingMatches={startingRoleMatches}
            privateReads={readsPrivate}
            frappRoles={frappRoles}
            issues={roleProblems}
            lock={rolesLock}
            onChange={(roleId, next) =>
              setRoleEdits((previous) => ({ ...previous, [roleId]: next }))
            }
          />
        ) : (
          <EmptyLine>{WIZARD_WAITS.roles}</EmptyLine>
        )
      ) : null}

      {step === "channels" && staged ? (
        <>
          {visibleScanWarnings.length > 0 ? (
            // Shown, never swallowed: most often, private archived threads
            // the read-only bot couldn't list. Whether the move is complete
            // turns on it.
            <section className="fr:flex fr:flex-col fr:gap-1">
              <h4 className="fr:m-0 fr:text-label fr:text-text">
                Some things could not be read
              </h4>
              <Group>
                {visibleScanWarnings.map((warning) => (
                  <Row key={warning} title={warning} wrap />
                ))}
              </Group>
            </section>
          ) : null}
          <ChannelMappingStep
            channels={staged.channels}
            choices={channelChoices}
            onChange={setChannelChoices}
            issues={channelIssues}
            knowsPrivacy={source === "bot"}
            readersOf={readersOf}
            onRescan={source === "bot" ? () => void rescan() : undefined}
            rescanning={discoverChannels.isPending}
            sidebarGroups={sidebarGroups}
            onSidebarGroups={setSidebarGroups}
          />
        </>
      ) : null}

      {step === "review" && staged ? (
        <ReviewStep
          staged={staged}
          serverName={
            staged.guildName ??
            (source === "bot" ? botConnection.data?.guild_name : null) ??
            null
          }
          source={source ?? "upload"}
          channelChoices={channelChoices}
          roles={staged.roles}
          roleChoices={roleChoices}
          readersOf={readersOf}
          messagesSince={messagesSince}
          onMessagesSinceChange={setMessagesSince}
          messagesSinceProblem={cutoff.problem}
          cutoffPreset={cutoffPreset}
          onCutoffPresetChange={(preset) => {
            setCutoffPreset(preset);
            setMessagesSince((current) => presetCutoff(preset, current));
          }}
          serverCreatedAt={discordCreatedAt(botConnection.data?.guild_id)}
          sidebarGroups={keptSidebarGroups(
            staged.channels,
            channelChoices,
            sidebarGroups,
          )}
        />
      ) : null}
    </div>
  );
}
