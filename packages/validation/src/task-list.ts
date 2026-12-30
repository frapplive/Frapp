/**
 * How many tasks one page of `GET /v1/tasks` asks for: the route's largest
 * `limit` (#4037). One value, because the
 * caller's own open tasks are read in more than one place that must agree:
 *
 * - `readAllTaskPages` (`@repo/hooks`) pages through the list at this size;
 * - `GET /v1/bootstrap` reads the first page for its `my_open_tasks` section;
 * - the SDK's first-screen batch lets the bootstrap answer only a first page
 *   at this size.
 */
export const TASK_LIST_PAGE_SIZE = 200;
