/**
 * Keeps every open page on the latest version. Browsers keep the site's
 * page for a while (GitHub Pages sets that, not the site), and a tab left
 * open never reloads; so the page asks for the published build's tag
 * (`version.json`, a tiny static file: nothing from the club's data) and
 * reloads itself when it differs from its own.
 */

const EVERY_MS = 10 * 60 * 1000;
/** Set before reloading for a tag, so a page that still gets the old one cannot loop. */
const RELOADED_FOR = 'clube:atualizado-para';

async function publishedBuild(): Promise<string | null> {
  try {
    const url = `${import.meta.env.BASE_URL}version.json?t=${String(Date.now())}`;
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) return null;
    const data = (await response.json()) as { build?: unknown };
    return typeof data.build === 'string' ? data.build : null;
  } catch {
    return null;
  }
}

function tryReload(build: string): boolean {
  try {
    if (sessionStorage.getItem(RELOADED_FOR) === build) return false;
    sessionStorage.setItem(RELOADED_FOR, build);
  } catch {
    // Without storage the guard is gone: still better to reload once now.
  }
  window.location.reload();
  return true;
}

/** Someone typing would lose what they typed: wait until they leave the page and come back. */
function isTyping(): boolean {
  const field = document.activeElement;
  return field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement;
}

export function startUpdateCheck() {
  if (!import.meta.env.PROD) return;
  let newer: string | null = null;

  const check = async (returning: boolean) => {
    const build = newer ?? (await publishedBuild());
    if (!build || build === __BUILD_ID__) return;
    newer = build;
    if (returning || !isTyping()) tryReload(build);
  };

  void check(true);
  window.setInterval(() => {
    if (document.visibilityState === 'visible') void check(false);
  }, EVERY_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void check(true);
  });
}
