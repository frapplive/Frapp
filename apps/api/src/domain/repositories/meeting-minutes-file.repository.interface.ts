import type { MeetingMinutesFile } from '../entities/meeting.entity';

export const MEETING_MINUTES_FILE_REPOSITORY =
  'MEETING_MINUTES_FILE_REPOSITORY';

/** A confirmed upload: everything but when it was stored. */
export type NewMeetingMinutesFile = Omit<MeetingMinutesFile, 'uploaded_at'>;

/**
 * A meeting's uploaded minutes (`meeting_minutes_files`, #6313). The row says
 * which file is the meeting's; who may read it is `MeetingService`'s rule,
 * asked by the service each time, never stored here.
 */
export interface IMeetingMinutesFileRepository {
  find(
    chapterId: string,
    meetingId: string,
  ): Promise<MeetingMinutesFile | null>;
  /**
   * Saves the upload as the meeting's file (an upsert on the meeting), and
   * returns the row it saved over, read just before, so the service deletes
   * that row's object. Two confirms at once may both name the same earlier
   * row; neither names the other's, so neither deletes a live file.
   */
  replace(data: NewMeetingMinutesFile): Promise<{
    saved: MeetingMinutesFile;
    replaced: MeetingMinutesFile | null;
  }>;
  /** Removes the meeting's file row; the removed row, whose object the service deletes, or null when none. */
  remove(
    chapterId: string,
    meetingId: string,
  ): Promise<MeetingMinutesFile | null>;
}
