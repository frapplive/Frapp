import { createHash } from 'node:crypto';

/**
 * A name-based UUID (RFC 4122 version 5 layout, SHA-1 of `name`): the same
 * name always gives the same id. For ids the server makes up and must make
 * the same way again, such as a mention's id for a class standing or the
 * idempotency key of a message sent for minutes.
 */
export function nameBasedUuid(name: string): string {
  const bytes = createHash('sha1').update(name).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
