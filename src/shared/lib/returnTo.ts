/**
 * The page somebody was opening when they were sent to sign in, and WHOSE it
 * was.
 *
 * Signing out on a page sends the now signed-out tab to /auth?next=<that
 * page>. Without an owner, the NEXT person to sign in on that tab was taken
 * there: an admin's /my-ministry/<id> opened for a volunteer (Mulu, 2 Dec).
 *
 * So the route guard records, per browser tab (sessionStorage), the page and
 * the id of whoever was last signed in on this tab (null for a fresh visitor,
 * e.g. a parent opening a consent link from an email). After sign-in the page
 * is honoured only for that same person, or for a fresh visitor; anyone else
 * goes to their own home. Access is then checked by the page's own route
 * guard, which sends anyone who cannot use it to their home as well.
 *
 * Storage can be unavailable (private mode, blocked site data): every access
 * is wrapped, and without storage a `next` is treated as a fresh visitor's.
 */
const LAST_USER_KEY = "alic.lastSignedInUser";
const RETURN_TO_KEY = "alic.signInReturnTo";

export interface ReturnTo {
  path: string;
  /** Who was signed in on this tab when the page was recorded; null = nobody. */
  owner: string | null;
}

function read(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    /* storage unavailable: nothing to remember */
  }
}

/** Called while someone is signed in, so a later sign-out knows who it was. */
export function rememberSignedInUser(userId: string): void {
  if (read(LAST_USER_KEY) !== userId) write(LAST_USER_KEY, userId);
}

/** Called when a signed-out tab is sent to sign in on its way to `path`. */
export function rememberReturnTo(path: string): void {
  const value: ReturnTo = { path, owner: read(LAST_USER_KEY) };
  write(RETURN_TO_KEY, JSON.stringify(value));
}

/** Read and forget the recorded page (it is good for one sign-in only). */
export function takeReturnTo(): ReturnTo | null {
  const raw = read(RETURN_TO_KEY);
  write(RETURN_TO_KEY, null);
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<ReturnTo>;
    return typeof v.path === "string"
      ? { path: v.path, owner: typeof v.owner === "string" ? v.owner : null }
      : null;
  } catch {
    return null;
  }
}

/**
 * Whether the `next` page (already checked by safeNext) may be honoured for
 * the person who just signed in.
 *
 *   recorded for this page, owned by this person      -> yes
 *   recorded for this page, nobody was signed in      -> yes (an email link)
 *   recorded for this page, owned by SOMEONE ELSE     -> no
 *   nothing recorded for this page (a typed or shared /auth?next= address)
 *                                                     -> yes; the page's own
 *                                                        guard checks access
 */
export function mayReturnTo(next: string, recorded: ReturnTo | null, userId: string | null): boolean {
  if (!recorded || recorded.path !== next) return true;
  if (recorded.owner === null) return true;
  return recorded.owner === userId;
}
