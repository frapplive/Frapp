import { useLocation, useNavigate } from "react-router";

/**
 * True when the page has nothing of the app's before it: opened from outside (a link, a new tab), or put in the place of
 * a page that was (`state.outside`), since a replaced page gets a key of its own and `key === "default"` is lost.
 */
export const isOutside = (location: { key: string; state: unknown }) => location.key === "default" || Boolean((location.state as { outside?: boolean } | null)?.outside);

/** Back: where the person came from inside the app, or `home` in the page's place when they opened it from outside. */
export function useBack(home: string) {
  const navigate = useNavigate();
  const location = useLocation();
  return () => void (isOutside(location) ? navigate(home, { replace: true, state: { outside: true } }) : navigate(-1));
}
