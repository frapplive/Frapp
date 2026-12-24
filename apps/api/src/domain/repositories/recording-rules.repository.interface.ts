export const RECORDING_RULES_REPOSITORY = 'RECORDING_RULES_REPOSITORY';

/** Whom the API's rows leave out, and whom they may name (`rows.ts`). */
export interface IRecordingRulesRepository {
  /**
   * Every chapter that turned recording off, and everyone whose every chapter
   * did, in one set of ids. A synthetic chapter counts as on: its rows are how
   * a deploy check proves that rows arrive.
   */
  findOff(): Promise<Set<string>>;
  /** The user ids behind these sign-in emails. */
  findUserIds(emails: readonly string[]): Promise<Set<string>>;
}
