/** What a server action returns when the browser should open another page next. */
export type OpenPage = { ok: true; url: string };

/**
 * Opens `url` with a full page load. Used after server actions instead of redirect() or
 * router.push(): the client router sometimes never finished that step (seen in CI and locally),
 * which left the button spinning although the action had worked.
 * The promise never settles, so the form stays busy until the new page is there.
 */
export function openPage(url: string): Promise<never> {
  window.location.assign(url);
  return new Promise<never>(() => {});
}
