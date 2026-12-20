/**
 * The app's entry for the phone picture check (#8381), and only for it: the
 * check bundles with `--entry-file pictures/entry.js`; every other build
 * starts at `expo-router/entry`, as package.json says.
 *
 * It sets the app's clock to the moment the recordings were made
 * (EXPO_PUBLIC_PICTURE_CLOCK, an ISO time), and lets it run on from there.
 * The recorded answers carry that moment's times and that moment's sign-in
 * token, so "Today", "12:03 AM" and the token's expiry read the same on
 * every run, whatever day the check runs.
 */
const start = Date.parse(process.env.EXPO_PUBLIC_PICTURE_CLOCK ?? "");
if (Number.isFinite(start)) {
  const RealDate = Date;
  const offset = start - RealDate.now();
  function PictureDate(...args) {
    if (!new.target) return new RealDate(RealDate.now() + offset).toString();
    return args.length ? new RealDate(...args) : new RealDate(RealDate.now() + offset);
  }
  PictureDate.prototype = RealDate.prototype;
  PictureDate.now = () => RealDate.now() + offset;
  PictureDate.parse = RealDate.parse;
  PictureDate.UTC = RealDate.UTC;
  globalThis.Date = PictureDate;
}

require("expo-router/entry");
