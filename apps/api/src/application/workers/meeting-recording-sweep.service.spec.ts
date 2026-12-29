import type { MeetingRecordingService } from '../services/meeting-recording.service';
import type { MeetingService } from '../services/meeting.service';
import { MeetingRecordingSweepService } from './meeting-recording-sweep.service';

function setup() {
  const recordings = {
    sweepAudio: jest.fn().mockResolvedValue(0),
    deleteExpired: jest.fn().mockResolvedValue(0),
  };
  const meetings = {
    settleLinks: jest.fn().mockResolvedValue(undefined),
    settleDeleted: jest.fn().mockResolvedValue(undefined),
  };
  return {
    recordings,
    meetings,
    sweep: new MeetingRecordingSweepService(
      recordings as unknown as MeetingRecordingService,
      meetings as unknown as MeetingService,
    ),
  };
}

describe('MeetingRecordingSweepService', () => {
  // Nothing else empties what was held of deleted minutes, or deletes their
  // stored files.
  it('settles deleted minutes whose Undo has passed', async () => {
    const { sweep, meetings } = setup();
    await sweep.handleDeletedMinutesSettling();
    expect(meetings.settleDeleted).toHaveBeenCalledTimes(1);
  });

  it('settles linked minutes, sweeps audio and drops old recordings on their own ticks', async () => {
    const { sweep, meetings, recordings } = setup();
    await sweep.handleLinkedMinutesNotices();
    expect(meetings.settleLinks).toHaveBeenCalledTimes(1);
    await sweep.handleMeetingAudioSweep();
    expect(recordings.sweepAudio).toHaveBeenCalledTimes(1);
    await sweep.handleMeetingRecordingRetentionSweep();
    expect(recordings.deleteExpired).toHaveBeenCalledTimes(1);
    expect(meetings.settleDeleted).not.toHaveBeenCalled();
  });
});
