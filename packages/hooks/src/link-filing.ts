import { useMemo, useState } from "react";
import {
  askSourceTarget,
  isDriveFileLink,
  LINK_FILING_WORDS,
  type AskLink,
  type AskSource,
} from "@repo/validation";
import { errorCopy } from "./error-copy";
import { ACCESS_WORDS, fileAccessBody } from "./resource-access";
import { fileAccessOptions, useAccessPicks } from "./resource-access-forms";
import {
  folderChoice,
  matchingFolderChoices,
  placeNamer,
  type FolderChoice,
} from "./resource-folder-picker";
import {
  buildResourceIndex,
  RESOURCE_AUDIENCE_LIMITED,
  resourceAudienceLabel,
} from "./resources-browse";
import { RESOURCES_WORDS } from "./resources-view";
import {
  documentAccessChoices,
  useDocumentAccessOptions,
  useDocumentFolders,
} from "./use-documents";
import {
  useAddGoogleDriveLink,
  type GoogleDriveLinkFiling,
  type LinkFilingAsk,
} from "./use-google-drive-links";

/**
 * Add to Documents on a link in a Frapp Intelligence answer (#8555, Paul
 * 2026-12-21: "defo need a "suggested" option pre highlighted and a search.
 * and we need to think about sharing perms when that comes"), worked out once
 * for web's popover and the phone's sheet: which folder it opens on, who each
 * folder shows the file to, and who will see it before Add is pressed.
 *
 * The server says where the member may put it and what each place would mean
 * (`useLinkFiling`), and decides again when it is added.
 */

/** Who will see the file: its folder's readers, the channel's, or some roles. */
export type LinkFilingWho = "folder" | "channel" | "roles";

type Reach = GoogleDriveLinkFiling["places"][number]["reach"];

/** The line over Add. `warns` when it goes to more people than had the link. */
export type LinkFilingNote = { warns: boolean; text: string };

/** What the filing read asks about one link, or null for one it can't hold. */
export function linkFilingAsk(
  link: Pick<AskLink, "url" | "title">,
  source: AskSource | undefined,
): LinkFilingAsk | null {
  if (!isDriveFileLink(link.url)) return null;
  const target = source ? askSourceTarget(source) : null;
  return {
    link: link.url,
    title: link.title,
    channel_id: target?.type === "message" ? target.channel_id : null,
    document_id: target?.type === "document" ? target.document_id : null,
  };
}

/**
 * Who will see the file, said before Add: the folder's own readers, or the
 * fewer the member picked. It warns when the folder shows it to someone who
 * couldn't see the link where it was posted.
 */
export function linkFilingNote({
  who,
  reach,
  audience,
  channel,
}: {
  who: LinkFilingWho;
  reach: Reach;
  /** The folder's readers by name (`resourceAudienceLabel`). */
  audience: string;
  /** The channel the link was posted in; null when a document held it. */
  channel: string | null;
}): LinkFilingNote {
  const words = LINK_FILING_WORDS;
  const said = (text: string) => ({ warns: false, text });
  if (who === "roles") return said(words.rolesOnly);
  if (who === "channel" && channel) return said(words.channelOnly(channel));
  const limited = audience === RESOURCE_AUDIENCE_LIMITED;
  if (channel && reach === "same") return said(words.samePeople(channel));
  if (channel && reach === "narrower") return said(words.narrower(channel));
  if (reach === "wider") {
    return {
      warns: true,
      text: channel
        ? limited
          ? words.widerUnnamed(channel)
          : words.wider(audience, channel)
        : limited
          ? words.widerThanDocumentUnnamed
          : words.widerThanDocument(audience),
    };
  }
  return said(
    limited ? `${ACCESS_WORDS.sameAsFolderLine}.` : words.audience(audience),
  );
}

/** One folder the file may go in, or the top of Resources. */
export type LinkFilingPlace = FolderChoice & {
  key: string;
  /** Its path, and who can see it: "Rush · Actives". */
  meta: string;
  audience: string;
  reach: Reach;
};

const TOP = "top";
const NO_FOLDERS: never[] = [];

export function useLinkFilingPicker({
  link,
  filing,
  askAgain,
  onAdded,
  onFailed,
}: {
  link: string;
  /** Null when it couldn't be read, which `retry` asks for again. */
  filing: GoogleDriveLinkFiling | null;
  askAgain: () => void;
  /** It is in Documents: the new document, and what to say. */
  onAdded: (document: { id: string; title: string }, line: string) => void;
  /** It couldn't be added, in words to show on the link's card. */
  onFailed: (reason: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(filing?.suggested_folder_id ?? null);
  // The suggestion is what it opens on, once: a later read of the same thing
  // never moves the pick.
  const [opened, setOpened] = useState(filing !== null);
  if (!opened && filing) {
    setOpened(true);
    setPicked(filing.suggested_folder_id);
  }
  const [who, setWho] = useState<LinkFilingWho>("folder");
  const foldersRead = useDocumentFolders();
  const accessRead = useDocumentAccessOptions();
  const add = useAddGoogleDriveLink();

  const access = documentAccessChoices(accessRead);
  const roleOptions = access.canLimit ? fileAccessOptions(access) : [];
  const roles = useAccessPicks(null, access.locked);
  const folders = foldersRead.data ?? NO_FOLDERS;
  const audienceOptions = accessRead.data?.options;
  const channel = filing?.channel?.name ?? null;

  const places = useMemo((): LinkFilingPlace[] => {
    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    const named = placeNamer(buildResourceIndex(folders, []));
    return (filing?.places ?? [])
      .flatMap(({ folder_id, reach }): LinkFilingPlace[] => {
        const folder = folder_id === null ? null : byId.get(folder_id);
        if (folder === undefined) return [];
        const audience = resourceAudienceLabel(
          folder?.who_can_see,
          audienceOptions,
        );
        const choice = folderChoice(
          folder?.name ?? null,
          RESOURCES_WORDS.top,
          named,
        );
        return [
          {
            ...choice,
            key: folder_id ?? TOP,
            audience,
            reach,
            meta: [
              choice.path,
              channel && reach === "same"
                ? LINK_FILING_WORDS.sameAsChannel(channel)
                : audience,
            ]
              .filter(Boolean)
              .join(" · "),
          },
        ];
      })
      .sort((a, b) =>
        a.name === null
          ? -1
          : b.name === null
            ? 1
            : a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
      );
  }, [folders, filing?.places, audienceOptions, channel]);

  const suggested = places.filter(
    ({ key }) => key === filing?.suggested_folder_id,
  );
  const searching = query.trim() !== "";
  const matching = new Set<FolderChoice>(matchingFolderChoices(places, query));
  const sections: { title: string | null; places: LinkFilingPlace[] }[] =
    searching
      ? [{ title: null, places: places.filter((one) => matching.has(one)) }]
      : [
          { title: LINK_FILING_WORDS.suggested, places: suggested },
          {
            title: LINK_FILING_WORDS.allFolders,
            places: places.filter((one) => !suggested.includes(one)),
          },
        ].filter((section) => section.places.length > 0);

  // One the search has hidden isn't chosen: Add files the folder on screen,
  // never one out of sight. Clearing the search brings it back.
  const chosen =
    places.find(
      (place) => place.key === picked && (!searching || matching.has(place)),
    ) ?? null;
  const channelList = filing?.channel?.who_can_see ?? null;
  const whoOptions = [
    {
      value: "folder" as const,
      label: LINK_FILING_WORDS.sameAsFolder,
      line: chosen?.audience ?? ACCESS_WORDS.sameAsFolderLine,
    },
    ...(channel && channelList
      ? [
          {
            value: "channel" as const,
            label: LINK_FILING_WORDS.onlyChannelLine(channel),
            line: LINK_FILING_WORDS.whereLinkWas,
          },
        ]
      : []),
    ...(roleOptions.length > 0
      ? [
          {
            value: "roles" as const,
            label: LINK_FILING_WORDS.chosenRoles,
            line: ACCESS_WORDS.onlyTheseLine,
          },
        ]
      : []),
  ];
  const unmet = !chosen
    ? LINK_FILING_WORDS.chooseFolder
    : who === "roles" && roles.picked.length === 0
      ? LINK_FILING_WORDS.chooseRoles
      : null;

  return {
    /** The folders are still being read, or couldn't be. */
    state:
      !filing || (!foldersRead.data && foldersRead.isError)
        ? ("failed" as const)
        : foldersRead.data
          ? ("ready" as const)
          : ("loading" as const),
    retry: () => {
      if (!filing) askAgain();
      if (!foldersRead.data) void foldersRead.refetch();
    },
    query,
    setQuery,
    sections,
    /** A search found nothing. */
    noMatch: searching && matching.size === 0,
    isChosen: (place: LinkFilingPlace) => place.key === chosen?.key,
    choose: (place: LinkFilingPlace) => setPicked(place.key),
    who,
    setWho,
    whoOptions,
    /** What the Who can see row reads; the row is left out with one choice. */
    whoValue:
      who === "channel" && channel
        ? LINK_FILING_WORDS.onlyChannel(channel)
        : who === "roles"
          ? LINK_FILING_WORDS.chosenRoles
          : LINK_FILING_WORDS.sameAsFolder,
    roleOptions,
    roles,
    note: chosen
      ? linkFilingNote({
          who,
          reach: chosen.reach,
          audience: chosen.audience,
          channel,
        })
      : null,
    unmet,
    pending: add.isPending,
    submit: () => {
      if (!chosen || unmet || add.isPending) return;
      // The promise, not `mutate`'s callbacks: a picker closed while its file
      // is on the way still says how it went.
      add
        .mutateAsync({
          link,
          folder: chosen.name,
          whoCanSee:
            who === "channel"
              ? channelList
              : who === "roles"
                ? fileAccessBody(roles.picked, access.locked)
                : null,
        })
        .then(
          ({ id, title }) =>
            onAdded(
              { id, title },
              LINK_FILING_WORDS.addedTo(
                chosen.name === null ? RESOURCES_WORDS.resources : chosen.label,
              ),
            ),
          (error: unknown) =>
            onFailed(
              errorCopy(error, undefined, { serverWritesForMembers: true }),
            ),
        );
    },
  };
}
