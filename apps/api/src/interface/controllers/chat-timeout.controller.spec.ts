import { PATH_METADATA } from '@nestjs/common/constants';
import { ChatTimeoutController } from './chat-timeout.controller';

/**
 * Chat mutes (#6334): Nest matches routes in the order a controller declares
 * them, so `members/:id/chat-mutes/everywhere` must come before
 * `members/:id/chat-mutes/:channelId`, or every all-channels mute and unmute
 * would reach the channel route and fail its UUID check (400).
 */
describe('ChatTimeoutController route order', () => {
  const paths = Object.getOwnPropertyNames(ChatTimeoutController.prototype)
    .map((name) => {
      const handler = (
        ChatTimeoutController.prototype as unknown as Record<string, unknown>
      )[name];
      return typeof handler === 'function'
        ? (Reflect.getMetadata(PATH_METADATA, handler) as string | undefined)
        : undefined;
    })
    .filter((path): path is string => typeof path === 'string');

  it('declares the everywhere routes before the channel routes', () => {
    const everywhere = paths.indexOf('members/:id/chat-mutes/everywhere');
    const channel = paths.indexOf('members/:id/chat-mutes/:channelId');
    expect(everywhere).toBeGreaterThanOrEqual(0);
    expect(channel).toBeGreaterThan(everywhere);
    expect(paths.lastIndexOf('members/:id/chat-mutes/everywhere')).toBeLessThan(
      channel,
    );
  });
});
