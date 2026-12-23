import { BadRequestException, NotFoundException } from '@nestjs/common';
import { type TaskPhoto, type TaskView } from '#domain/entities/task.entity';
import {
  noDetails,
  REF,
  PROOF,
  photo,
  inProgress,
  taskServices,
  type TaskServices,
} from '#test/helpers/task-services.fixture';

describe('TaskPhotoService', () => {
  let mockTaskRepo: TaskServices['mockTaskRepo'];
  let mockStorage: TaskServices['mockStorage'];
  let taskReads: TaskServices['taskReads'];
  let taskPhotos: TaskServices['taskPhotos'];

  beforeEach(async () => {
    ({ mockTaskRepo, mockStorage, taskReads, taskPhotos } =
      await taskServices());
  });

  describe('photos and proof kinds (#4565, #4635)', () => {
    it("mints an upload URL in the uploader's own folder of the chapter tasks prefix, photos only", async () => {
      const ticket = await taskPhotos.requestPhotoUploadUrl({
        chapterId: 'CH-1',
        userId: 'ADMIN-1',
        filename: 'mess.jpg',
        contentType: 'image/jpeg',
      });
      expect(ticket.storagePath).toMatch(
        /^chapters\/ch-1\/tasks\/admin-1\/[0-9a-f-]+\/mess\.jpg$/,
      );
      expect(mockStorage.getSignedUploadUrl).toHaveBeenCalledWith(
        'tasks',
        ticket.storagePath,
        'image/jpeg',
      );
      await expect(
        taskPhotos.requestPhotoUploadUrl({
          chapterId: 'ch-1',
          userId: 'admin-1',
          filename: 'slip.pdf',
          contentType: 'application/pdf',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    describe('withPhotoLinks (#4646)', () => {
      const view = (id: string, photos: TaskPhoto[]) =>
        ({ ...inProgress(), id, photos }) as TaskView;

      it('signs every photo of a read in one inline call, with its expiry', async () => {
        const before = Date.now();
        const [first, second] = await taskPhotos.withPhotoLinks('ch-1', [
          view('task-1', [photo('ph-1', 'reference', REF)]),
          view('task-2', [photo('ph-2', 'proof', PROOF)]),
        ]);

        expect(mockStorage.getSignedDownloadUrls).toHaveBeenCalledTimes(1);
        expect(mockStorage.getSignedDownloadUrls).toHaveBeenCalledWith(
          'tasks',
          [REF, PROOF],
          3600,
        );
        expect(first.photos?.[0].url).toBe(`https://view/${REF}`);
        expect(second.photos?.[0].url).toBe(`https://view/${PROOF}`);
        const expires = Date.parse(second.photos![0].url_expires_at!);
        expect(expires).toBeGreaterThanOrEqual(before + 3600 * 1000);
        expect(expires).toBeLessThanOrEqual(Date.now() + 3600 * 1000);
        expect(mockStorage.getSignedDownloadUrl).not.toHaveBeenCalled();
      });

      it('signs nothing outside the chapter, and leaves it without a link', async () => {
        const OTHER = 'chapters/ch-2/tasks/p/x.jpg';
        const [linked] = await taskPhotos.withPhotoLinks('ch-1', [
          view('task-1', [
            photo('ph-1', 'reference', REF),
            photo('ph-2', 'reference', OTHER, 1),
          ]),
        ]);
        expect(mockStorage.getSignedDownloadUrls).toHaveBeenCalledWith(
          'tasks',
          [REF],
          3600,
        );
        expect(linked.photos?.[1]).toMatchObject({
          id: 'ph-2',
          url: null,
          url_expires_at: null,
        });
      });

      it('keeps the read when signing fails, with no links', async () => {
        mockStorage.getSignedDownloadUrls.mockRejectedValueOnce(
          new Error('storage down'),
        );
        const [linked] = await taskPhotos.withPhotoLinks('ch-1', [
          view('task-1', [photo('ph-1', 'reference', REF)]),
        ]);
        expect(linked.photos?.[0]).toMatchObject({
          id: 'ph-1',
          url: null,
          url_expires_at: null,
        });
      });

      it('calls storage not at all for views with no photos', async () => {
        await taskPhotos.withPhotoLinks('ch-1', [view('task-1', [])]);
        expect(mockStorage.getSignedDownloadUrls).not.toHaveBeenCalled();
      });

      it('leaves the service’s own reads unsigned (the calendar feed, Ask)', async () => {
        mockTaskRepo.findById.mockResolvedValue(inProgress());
        mockTaskRepo.readTaskDetails.mockResolvedValue(
          noDetails({ photos: [photo('ph-1', 'reference', REF)] }),
        );
        const read = await taskReads.findById('task-1', 'ch-1');
        expect(read.photos?.[0].url).toBeUndefined();
        expect(mockStorage.getSignedDownloadUrls).not.toHaveBeenCalled();
      });
    });

    describe('getPhotoDownloadUrl', () => {
      it('signs one of the task’s photos by id', async () => {
        mockTaskRepo.findPhotos.mockResolvedValue([
          photo('ph-1', 'reference', REF),
          photo('ph-2', 'proof', PROOF),
        ]);
        await expect(
          taskPhotos.getPhotoDownloadUrl('task-1', 'ch-1', 'ph-2'),
        ).resolves.toEqual({ url: 'https://view' });
        expect(mockTaskRepo.findPhotos).toHaveBeenCalledWith('ch-1', [
          'task-1',
        ]);
        expect(mockStorage.getSignedDownloadUrl).toHaveBeenCalledWith(
          'tasks',
          PROOF,
          3600,
        );
      });

      it('404s a photo the task does not have', async () => {
        await expect(
          taskPhotos.getPhotoDownloadUrl('task-1', 'ch-1', 'ph-9'),
        ).rejects.toThrow(NotFoundException);
        expect(mockStorage.getSignedDownloadUrl).not.toHaveBeenCalled();
      });

      it('signs a photo saved before paths had a member folder (#6337)', async () => {
        const OLD = 'chapters/ch-1/tasks/p1/old.jpg';
        mockTaskRepo.findPhotos.mockResolvedValue([
          photo('ph-1', 'reference', OLD),
        ]);
        await expect(
          taskPhotos.getPhotoDownloadUrl('task-1', 'ch-1', 'ph-1'),
        ).resolves.toEqual({ url: 'https://view' });
        expect(mockStorage.getSignedDownloadUrl).toHaveBeenCalledWith(
          'tasks',
          OLD,
          3600,
        );
      });

      it('deletes a photo saved before paths had a member folder (#6337)', async () => {
        const OLD = 'chapters/ch-1/tasks/p1/old.jpg';
        await taskPhotos.releasePhotos('ch-1', [OLD]);
        expect(mockStorage.deleteFiles).toHaveBeenCalledWith('tasks', [OLD]);
      });

      it('signs nothing outside the chapter', async () => {
        mockTaskRepo.findPhotos.mockResolvedValue([
          photo('ph-1', 'proof', 'chapters/ch-2/tasks/p/x.jpg'),
        ]);
        await expect(
          taskPhotos.getPhotoDownloadUrl('task-1', 'ch-1', 'ph-1'),
        ).rejects.toThrow(NotFoundException);
        expect(mockStorage.getSignedDownloadUrl).not.toHaveBeenCalled();
      });
    });
  });
});
