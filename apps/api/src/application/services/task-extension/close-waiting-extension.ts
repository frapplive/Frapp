import type { Logger } from '@nestjs/common';
import type { ITaskExtensionRequestRepository } from '#domain/repositories/task-extension-request.repository.interface';
import { reportCaughtFailure } from '../../../infrastructure/observability/report-caught-failure';

/**
 * Closes the task's waiting request for more time, as `withdrawn` (#6096,
 * tasks.md § Asking for more time): the task was marked done, re-dated,
 * given a fixed deadline or handed over first. The change stands if it
 * fails; the request is then closed when an officer acts on it.
 */
export async function closeWaitingExtension(
  extensionRepo: ITaskExtensionRequestRepository,
  logger: Logger,
  chapterId: string,
  taskId: string,
): Promise<void> {
  try {
    await extensionRepo.withdrawPending(chapterId, taskId);
  } catch (error) {
    reportCaughtFailure(logger, {
      level: 'warning',
      site: 'task-withdraw-extension',
      message: `could not close the waiting extension on task ${taskId}`,
      error,
    });
  }
}
