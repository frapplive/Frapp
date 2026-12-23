/** "2 hours 30 minutes", "45 minutes", "3 hours". Nothing is "0 minutes". */
export function durationWords(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes));
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  const hourPart = `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  const restPart = `${rest} ${rest === 1 ? 'minute' : 'minutes'}`;
  if (hours === 0) return restPart;
  return rest === 0 ? hourPart : `${hourPart} ${restPart}`;
}
