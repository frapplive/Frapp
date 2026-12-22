/**
 * What an event's attachments say on web and the phone alike (#7974), beside
 * the words every list of Frapp links shares (`FRAPP_LINK_COPY`). Its own
 * file, so the agenda, whose editor saves both lists, can say one of them.
 */
export const EVENT_ATTACHMENT_WORDS = {
  uploadFile: "Upload a file",
  photo: "Photo",
  recent: "Recent",
  webLink: "Web link",
  name: "Name",
  /** Attach's hover word on an address the event already has. */
  held: "Already attached",
  uploading: "Uploading",
  uploadFailed: "Didn't upload",
  tryAgain: "Try again",
  rename: "Rename",
  renameTitle: "Rename link",
  save: "Save",
  remove: "Remove",
  removed: (name: string) => `Removed ${name}`,
  /** One whose name this member can't read. */
  removedUnnamed: "Removed the attachment",
  tooLarge: (name: string, limit: string) => `${name} is over ${limit}`,
  wrongType: (name: string) => `${name} isn't a type Resources takes`,
  saveFailed: "Couldn't save the attachments. Your last change was undone.",
  attachFailed: (name: string) => `Couldn't attach ${name}.`,
} as const;
