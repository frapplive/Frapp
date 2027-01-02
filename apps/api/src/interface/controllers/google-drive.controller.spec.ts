import { validate } from 'class-validator';
import { createUnguardedTestingModule } from '#test/helpers/guard-stubs.factory';
import { ChapterDocumentService } from '../../application/services/chapter-document.service';
import { GoogleDriveAccessService } from '../../application/services/google-drive/google-drive-access.service';
import { GoogleDriveService } from '../../application/services/google-drive/google-drive.service';
import { TurnOnGoogleDriveAccessDto } from '../dtos/google-drive-access.dto';
import { GoogleDriveController } from './google-drive.controller';

const SEEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';

describe('GoogleDriveController: who can open the folder in Drive (#6598)', () => {
  const access = {
    startReview: jest.fn(),
    review: jest.fn(),
    turnOn: jest.fn(),
    turnOff: jest.fn(),
  };
  let controller: GoogleDriveController;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await createUnguardedTestingModule({
      controllers: [GoogleDriveController],
      providers: [
        { provide: GoogleDriveService, useValue: {} },
        { provide: ChapterDocumentService, useValue: {} },
        { provide: GoogleDriveAccessService, useValue: access },
      ],
    }).compile();
    controller = module.get(GoogleDriveController);
  });

  it('starts a review as the caller, and shows it', async () => {
    const reading = { ready: false };
    const ready = { ready: true };
    access.startReview.mockResolvedValue(reading);
    access.review.mockResolvedValue(ready);

    await expect(
      controller.startAccessReview('chapter-1', 'user-1'),
    ).resolves.toBe(reading);
    await expect(controller.accessReview('chapter-1', 'user-1')).resolves.toBe(
      ready,
    );

    expect(access.startReview).toHaveBeenCalledWith('chapter-1', 'user-1');
    expect(access.review).toHaveBeenCalledWith('chapter-1', 'user-1');
  });

  it('turns it on with what the caller was shown', async () => {
    const on = { state: 'on' };
    access.turnOn.mockResolvedValue(on);

    await expect(
      controller.turnAccessOn('chapter-1', 'user-1', { seen: SEEN }),
    ).resolves.toBe(on);
    expect(access.turnOn).toHaveBeenCalledWith('chapter-1', 'user-1', SEEN);
  });

  it('turns it off as the caller, and answers nothing', async () => {
    await expect(
      controller.turnAccessOff('chapter-1', 'user-1'),
    ).resolves.toBeUndefined();
    expect(access.turnOff).toHaveBeenCalledWith('chapter-1', 'user-1');
  });

  it.each([
    [SEEN, 0],
    [undefined, 1],
    ['', 1],
    ['not a review', 1],
  ])('takes only a review’s own mark to turn it on (%s)', async (seen, n) => {
    const body = Object.assign(new TurnOnGoogleDriveAccessDto(), { seen });
    await expect(validate(body)).resolves.toHaveLength(n);
  });
});
