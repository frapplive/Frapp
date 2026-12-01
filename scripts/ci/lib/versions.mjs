/**
 * Plain `x.y.z` versions, compared part by part as numbers: a negative number,
 * zero or a positive number as `a` is below, equal to or above `b`, so it sorts
 * too. Callers check the shape first; the desktop release and the phone's
 * release tags both order versions here.
 */
export function compareVersions(a, b) {
  const pa = String(a).split(".").map(Number);
  const pb = String(b).split(".").map(Number);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}
