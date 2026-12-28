export type AuditLineProps = {
  /** "Jordan Hale changed the role Treasurer". */
  says: string;
  /** Which fields: "name, color". */
  detail?: string | null;
  /** When it was, and Pinned. */
  asides: readonly string[];
};
