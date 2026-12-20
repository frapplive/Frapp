/**
 * The app's clock for the phone picture check (#8381): set to the moment the
 * recordings were made (EXPO_PUBLIC_PICTURE_CLOCK, an ISO time) and running
 * on from there. The recorded answers carry that moment's times and that
 * moment's sign-in token, so "Today", "12:03 AM" and the token's expiry read
 * the same on every run, whatever day the check runs. Imported first by
 * `entry.ts`, before anything reads the time.
 */
const start = Date.parse(process.env.EXPO_PUBLIC_PICTURE_CLOCK ?? "");
if (Number.isFinite(start)) {
  const RealDate = Date;
  const offset = start - RealDate.now();
  const now = () => RealDate.now() + offset;
  function PictureDate(this: unknown, ...args: unknown[]) {
    if (!new.target) return new RealDate(now()).toString();
    return args.length
      ? new RealDate(...(args as ConstructorParameters<DateConstructor>))
      : new RealDate(now());
  }
  PictureDate.prototype = RealDate.prototype;
  PictureDate.now = now;
  PictureDate.parse = RealDate.parse;
  PictureDate.UTC = RealDate.UTC;
  globalThis.Date = PictureDate as unknown as DateConstructor;
}

export {};
