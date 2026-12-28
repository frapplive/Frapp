/** Whether it can be taken out of the channel yet. */
export const channelTurnStates: Record<string, { dismissable: boolean }> = {
  "being answered": { dismissable: false },
  answered: { dismissable: true },
};
