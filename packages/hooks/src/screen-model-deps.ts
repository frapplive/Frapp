/*
 * What a model both apps' screens share (`members-classes-model.ts`,
 * `chapter-profile-model.ts`, `members-page-model.ts`) takes from the app
 * drawing it: its toast, a mutation's call, and its `savedOrSaid`, so the
 * model holds the rules and each app keeps its own drawing and feedback.
 */

/** The app's toast, given one line. */
export type Say = (line: string) => void;

/** The part of a react-query mutation a model calls. */
export type Mutation<In> = {
  mutateAsync: (input: In) => Promise<unknown>;
  isPending: boolean;
};

/**
 * What a field that saves on its own resolves to: `true` once it lands, or
 * the failure in plain words (each app's `saved-field.tsx`).
 */
export type SavedOrSaid = (
  send: () => Promise<unknown>,
  failed?: string,
) => Promise<true | string>;
