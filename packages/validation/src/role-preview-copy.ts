/**
 * "View as a role" (#4072): the words both apps say for it, the same on web
 * and the phone. The row on a role's page names the role ("View as
 * Brothers"); the bar every screen shows while it runs names it again, says
 * changes are off, and offers the one way out. The refusal a write gets
 * meanwhile is `errorCopy`'s (`client.role_preview`).
 */
export const ROLE_PREVIEW_WORDS = {
  viewAs: (role: string) => `View as ${role}`,
  viewAsLine: "See Frapp as a member who holds only this role",
  viewingAs: (role: string) => `Viewing as ${role}`,
  previewLine: "Changes are off until you exit",
  exitPreview: "Exit preview",
} as const;
