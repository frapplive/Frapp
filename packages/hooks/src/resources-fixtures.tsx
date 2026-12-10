import type { components } from "@repo/api-sdk";

/**
 * Rows for the Resources specs, typed from the API's own schemas so a
 * contract change breaks them at compile time. A `.tsx` file, like
 * `test-utils.tsx`, so package.json's `./*` export never exposes it to the apps.
 */
export type FolderRow = components["schemas"]["DocumentFolderDto"];
export type DocumentRow = components["schemas"]["ChapterDocumentDto"];

let nextId = 0;

export function folderRow(
  name: string,
  over: Partial<FolderRow> = {},
): FolderRow {
  nextId += 1;
  return {
    id: `folder-${nextId}`,
    chapter_id: "chapter-1",
    name,
    sort_order: 0,
    created_at: "2026-11-01T00:00:00Z",
    pinned_at: null,
    who_can_see: null,
    can_edit: [],
    can_manage: [],
    my_level: "view",
    my_can_add: false,
    drive_folder_id: null,
    minutes_series_key: null,
    ...over,
  };
}

export function documentRow(
  title: string,
  over: Partial<DocumentRow> = {},
): DocumentRow {
  nextId += 1;
  return {
    id: `doc-${nextId}`,
    chapter_id: "chapter-1",
    title,
    description: null,
    folder: null,
    storage_path: `chapter-1/${nextId}.pdf`,
    uploaded_by: "user-uploader",
    created_at: "2026-11-01T00:00:00Z",
    content_type: "application/pdf",
    byte_size: 1024,
    document_type: null,
    effective_date: null,
    pinned_at: null,
    drive_file_id: null,
    drive_modified_at: null,
    drive_url: null,
    drive_held_folder_id: null,
    drive_link_status: null,
    drive_synced_at: null,
    who_can_see: null,
    meeting_id: null,
    ...over,
  };
}

/** A copy from the connected Drive folder, changed in Drive at `modified`. */
export function driveCopy(
  title: string,
  folder: string,
  modified: string,
  over: Partial<DocumentRow> = {},
): DocumentRow {
  return documentRow(title, {
    folder,
    uploaded_by: null,
    // Every copy arrived when the Drive was connected.
    created_at: "2026-11-27T12:00:00Z",
    drive_file_id: `drive-${title}`,
    drive_modified_at: modified,
    drive_url: `https://drive.google.com/file/d/${encodeURIComponent(title)}/view`,
    ...over,
  });
}

/** A folder sync made, officers only as the real Drive's are. */
export function driveFolder(
  name: string,
  over: Partial<FolderRow> = {},
): FolderRow {
  return folderRow(name, {
    drive_folder_id: `drive-folder-${name}`,
    who_can_see: ["tier:officers"],
    ...over,
  });
}

export type MeetingRow = components["schemas"]["MeetingListItemDto"];

/**
 * The row that files a meeting's posted minutes in Resources (#5949): no
 * file, its minutes' id, and what the Minutes list shows of them.
 */
export function minutesDocument(
  meetingId: string,
  folder: string,
  minutes: Partial<NonNullable<DocumentRow["minutes"]>> & {
    event_name: string;
    event_start_time: string;
  },
  over: Partial<DocumentRow> = {},
): DocumentRow {
  return documentRow(minutes.event_name, {
    folder,
    storage_path: null,
    uploaded_by: null,
    content_type: null,
    byte_size: null,
    meeting_id: meetingId,
    minutes: {
      meeting_id: meetingId,
      meeting_type: "chapter",
      other_label: null,
      decision_count: 0,
      action_item_count: 0,
      recorded: false,
      gist: null,
      ...minutes,
    },
    ...over,
  });
}

/** One row of `GET /v1/meetings`. */
export function meetingRow(
  id: string,
  over: Partial<MeetingRow> & { event_name: string; event_start_time: string },
): MeetingRow {
  return {
    id,
    event_id: `event-${id}`,
    meeting_type: "chapter",
    other_label: null,
    status: "posted",
    created_by: "user-secretary",
    posted_at: over.event_start_time,
    updated_at: over.event_start_time,
    series_key: null,
    series_rule: null,
    decision_count: 0,
    action_item_count: 0,
    recorded: false,
    gist: null,
    started: true,
    recording_by: null,
    ...over,
  };
}
