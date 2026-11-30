import { SupabaseMeetingMinutesFileRepository } from './supabase-meeting-minutes-file.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  USER_SHARED,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for `meeting_minutes_files` (#6313). A row names the object
 * a meeting's uploaded minutes are stored as, so a chapter filter that
 * slipped would sign one chapter's minutes file for another.
 */

// The same meeting and upload ids in both chapters, so only the chapter
// filter separates them (the harness's rule for twins).
const MEETING = '0c000000-0000-4000-8000-000000000633';
const UPLOAD = '0c000000-0000-4000-8000-000000000634';
const AT = '2026-11-30T00:00:00.000Z';

const row = {
  meeting_id: MEETING,
  upload_id: UPLOAD,
  storage_path: 'shared/minutes.pdf',
  file_name: 'minutes.pdf',
  mime_type: 'application/pdf',
  size_bytes: 1000,
  uploaded_by: USER_SHARED,
  uploaded_at: AT,
};

describe('SupabaseMeetingMinutesFileRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseMeetingMinutesFileRepository;

  beforeEach(() => {
    // The table's key is meeting_id; the harness tracks rows by an id.
    harness = createTenantHarness({
      tables: {
        meeting_minutes_files: [
          inA({ id: 'file-a', ...row }),
          inB({ id: 'file-b', ...row }),
        ],
      },
      collisionExempt: { meeting_minutes_files: ['uploaded_by'] },
    });
    repo = new SupabaseMeetingMinutesFileRepository(harness.client);
  });

  it("find reads only the caller chapter's file", async () => {
    const found = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.find(CHAPTER_B, MEETING),
    );
    expect(found?.chapter_id).toBe(CHAPTER_B);
  });

  it("replace reads the caller chapter's earlier file and writes under its chapter", async () => {
    const NEW_UPLOAD = '0c000000-0000-4000-8000-000000000635';
    const { saved, replaced } = await harness.expectTenantScoped(
      CHAPTER_A,
      () =>
        repo.replace({
          ...row,
          chapter_id: CHAPTER_A,
          upload_id: NEW_UPLOAD,
          storage_path: 'chapter-a/new.pdf',
        }),
    );
    expect(replaced?.chapter_id).toBe(CHAPTER_A);
    expect(saved.chapter_id).toBe(CHAPTER_A);
    const chapterB = harness
      .rows('meeting_minutes_files')
      .find((r) => r.chapter_id === CHAPTER_B);
    expect(chapterB?.upload_id).toBe(UPLOAD);
  });

  it("remove takes only the caller chapter's file", async () => {
    const removed = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.remove(CHAPTER_A, MEETING),
    );
    expect(removed?.chapter_id).toBe(CHAPTER_A);
    expect(
      harness.rows('meeting_minutes_files').map((r) => r.chapter_id),
    ).toEqual([CHAPTER_B]);
  });
});
