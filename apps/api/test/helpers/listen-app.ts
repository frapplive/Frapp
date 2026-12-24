import type { INestApplication } from '@nestjs/common';

/**
 * Starts an app for SuperTest, in place of `app.init()`. Handed a server that
 * isn't listening, SuperTest opens one on a new port and closes it again for
 * every request, and one of those can hang (#8780). It leaves one that is
 * already listening alone; `app.close()` ends it.
 */
export async function listenForTests(app: INestApplication): Promise<void> {
  await app.listen(0, '127.0.0.1');
}
