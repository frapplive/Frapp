/*
 * What a model both apps' screens share (`members-classes-model.ts`,
 * `chapter-profile-model.ts`, `members-page-model.ts`) takes from the app
 * drawing it beside its `Tell`: a mutation's call, so the model holds the
 * rules and each app keeps its own drawing and feedback.
 */

/** The part of a react-query mutation a model calls. */
export type Mutation<In> = {
  mutateAsync: (input: In) => Promise<unknown>;
  isPending: boolean;
};
