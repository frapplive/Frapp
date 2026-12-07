import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The host check-in screen (s22) on every installed phone reads these fields
 * of the mint answer by name: the QR, the typed code and the countdown
 * (#3445). Each must stay a REQUIRED property of the route's 200 response in
 * the committed contract, because that is what oasdiff's
 * `response-required-property-removed` rule (ERR) compares: dropping or
 * renaming one there is reported as breaking by `check:api-breaking`, and by
 * the blocking `check:api-breaking:shipped` once a store build made from a
 * contract carrying this schema is recorded. Builds recorded before #3445 had
 * no schema for this route, so against them the drop would look additive.
 *
 * Read from `apps/api/openapi.json`, not the DTO, because the contract is
 * what oasdiff diffs; `check:api-contract` keeps the two in step.
 */
const FIELDS_PHONES_READ = ['qrPayload', 'manualCode', 'rotatesInMs'];

describe('GET /v1/events/{eventId}/attendance/check-in-token contract', () => {
  const spec = JSON.parse(
    readFileSync(join(__dirname, '../../../openapi.json'), 'utf8'),
  ) as {
    paths: Record<string, Record<string, unknown>>;
    components: { schemas: Record<string, unknown> };
  };

  function okSchemaName(): string | undefined {
    const op = spec.paths['/v1/events/{eventId}/attendance/check-in-token']
      ?.get as
      | {
          responses?: Record<
            string,
            { content?: Record<string, { schema?: { $ref?: string } }> }
          >;
        }
      | undefined;
    const ref =
      op?.responses?.['200']?.content?.['application/json']?.schema?.$ref;
    return ref?.replace('#/components/schemas/', '');
  }

  it('answers 200 with MintedCheckInTokenDto', () => {
    expect(okSchemaName()).toBe('MintedCheckInTokenDto');
  });

  it.each(FIELDS_PHONES_READ)('declares %s as required', (field) => {
    const schema = spec.components.schemas[okSchemaName() ?? ''] as
      { required?: string[]; properties?: Record<string, unknown> } | undefined;
    expect(schema?.properties).toHaveProperty(field);
    expect(schema?.required).toContain(field);
  });
});
