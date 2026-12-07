import checked from './ai-structured-schemas.checked.json';
import {
  AI_STRUCTURED_SCHEMAS,
  providerSchemaFingerprint,
} from './ai-structured-schemas';

describe('AI reply formats checked against the provider', () => {
  // The provider refuses a format past a grammar size it does not publish,
  // and only a real call can tell (`ai-structured-schemas.ts`). A format
  // changed since its last check fails here until it is checked again.
  it.each(Object.keys(AI_STRUCTURED_SCHEMAS))(
    '%s matches the format last accepted by the provider',
    (name) => {
      const fingerprint = providerSchemaFingerprint(
        AI_STRUCTURED_SCHEMAS[name],
      );
      const last = (checked.fingerprints as Record<string, string>)[name];
      if (fingerprint !== last) {
        throw new Error(
          `${name}'s reply format changed since the provider last accepted it. ` +
            'Run `npm run check:ai-schemas -w apps/api` with ANTHROPIC_API_KEY ' +
            '(Infisical, staging) and commit the updated ai-structured-schemas.checked.json.',
        );
      }
    },
  );
});
