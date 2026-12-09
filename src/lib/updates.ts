// Whether there's a newer Deskmate than this one, for anyone who has switched the check on: asked
// of GitHub's latest release, once a launch. Nothing is downloaded or installed, and nothing in
// the answer is followed: Tompel only offers Deskmate's own page, from the app's fixed links.

/** Where GitHub answers with the latest published release: not a draft, not a pre-release. */
export const LATEST = "https://api.github.com/repos/itriumid/felterra-deskmate/releases/latest";

/** A version's numbers, as `[0, 1, 0]` from `0.1.0` or `v0.1.0`, or null if it isn't one. */
export function parts(version: string): [number, number, number] | null {
  const matched = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  return matched ? [Number(matched[1]), Number(matched[2]), Number(matched[3])] : null;
}

/** Whether `theirs` is a newer version than `mine`; never, if either isn't a version. */
export function newer(mine: string, theirs: string): boolean {
  const [a, b] = [parts(mine), parts(theirs)];
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return b[i] > a[i];
  return false;
}

/** The newest version, as `0.2.0`, if it's newer than `mine`; otherwise, or unknown, null. */
export async function newerVersion(mine: string, ask: typeof fetch = fetch): Promise<string | null> {
  try {
    const response = await ask(LATEST, {
      headers: { accept: "application/vnd.github+json" },
      // Nothing of this computer's goes with it: no cookies, no page it was asked from.
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    const answer: unknown = await response.json();
    const tag = typeof answer === "object" && answer !== null ? (answer as { tag_name?: unknown }).tag_name : null;
    if (typeof tag !== "string" || !newer(mine, tag)) return null;
    return parts(tag)!.join(".");
  } catch {
    // Offline, or GitHub didn't answer: nothing to tell.
    return null;
  }
}
