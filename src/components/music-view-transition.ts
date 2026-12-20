import { computeClosedCoverRect } from "./cd-flow-math";

interface MusicVtItem {
  id: string;
  coverUrl: string;
  title: string;
  genre: string[];
  dateLabel: string;
}

interface AstroNavigationEvent extends Event {
  from: URL;
  to: URL;
  loader?: () => Promise<void>;
  viewTransition?: ViewTransition;
}

export type WarmReturnHook = (
  host: HTMLElement,
  focusId: string | null,
  stageW: number,
  stageH: number,
) => boolean;

const STORAGE_KEY = "music:last-id";

let initialized = false;
let navGen = 0;
let outgoingTargetId: string | null = null;
let pendingReturnId: string | null = null;
let pendingEnterMusic = false;
let activeReturnId: string | null = null;
let activeColdEnter = false;
let activeReturnWarm = false;
let returnFinished: Promise<void> = Promise.resolve();
let outgoingHook: ((targetId: string) => void) | null = null;
let warmReattachHook: WarmReturnHook | null = null;
let fallbackCleanupTimer: number | undefined;

function normalizePath(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/")
    ? pathname.slice(0, -1)
    : pathname;
}

function isMusicListPath(pathname: string): boolean {
  return normalizePath(pathname) === "/music";
}

function matchAlbumId(pathname: string): string | null {
  const m = normalizePath(pathname).match(/^\/music\/([^/]+)$/);
  return m ? decodeURIComponent(m[1]) : null;
}

function saveLastId(id: string) {
  try {
    sessionStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function clearProxy() {
  window.clearTimeout(fallbackCleanupTimer);
  fallbackCleanupTimer = undefined;

  const caption = document.querySelector<HTMLElement>("[data-cd-caption]");
  if (caption) caption.style.visibility = "";

  const host = document.querySelector<HTMLElement>("[data-cd-canvas-host]");
  if (host) {
    host.style.opacity = "";
    host.style.transition = "";
  }

  const proxy = document.getElementById("music-vt-proxy");
  if (!proxy) return;

  for (const el of proxy.querySelectorAll<HTMLElement>("[data-vt-slot]")) {
    el.style.viewTransitionName = "";
  }
  const proxyCaption = proxy.querySelector<HTMLElement>(
    "[data-vt-caption-wrap]",
  );
  if (proxyCaption) proxyCaption.style.visibility = "";
  proxy.classList.add("hidden");
  proxy.style.opacity = "";
  proxy.style.transition = "";
}

function mountEnterFromOtherPage(gen: number) {
  const stage = document.querySelector<HTMLElement>("[data-cd-stage]");
  const host = document.querySelector<HTMLElement>("[data-cd-canvas-host]");
  if (!stage || !host) return;

  const stageW = Math.max(1, stage.clientWidth);
  const stageH = Math.max(1, stage.clientHeight);
  activeReturnWarm = !!warmReattachHook?.(host, null, stageW, stageH);

  if (activeReturnWarm) {
    document
      .querySelector<HTMLElement>("[data-cd-flow-shell]")
      ?.setAttribute("data-cd-returning", "");
    activeColdEnter = false;
    host.style.opacity = "1";
    host.style.transition = "";
  } else {
    activeColdEnter = true;
    host.style.opacity = "0";
    host.style.transition = "";

    const finishPromise = returnFinished;
    finishPromise.then(() => {
      if (gen !== navGen || !activeColdEnter) return;
      window.clearTimeout(fallbackCleanupTimer);
      fallbackCleanupTimer = window.setTimeout(() => {
        if (gen !== navGen) return;
        activeColdEnter = false;
        clearProxy();
      }, 2500);
    });
  }
}

function mountReturnProxy(id: string, gen: number) {
  document
    .querySelector<HTMLElement>("[data-cd-flow-shell]")
    ?.setAttribute("data-cd-returning", "");
  const dataEl = document.getElementById("music-vt-data");
  const proxy = document.getElementById("music-vt-proxy");
  const stage = document.querySelector<HTMLElement>("[data-cd-stage]");
  const host = document.querySelector<HTMLElement>("[data-cd-canvas-host]");
  if (!dataEl?.textContent || !proxy || !stage) return;

  let items: MusicVtItem[];
  try {
    items = JSON.parse(dataEl.textContent) as MusicVtItem[];
  } catch {
    return;
  }

  const album = items.find((item) => item.id === id);
  if (!album) return;

  const stageW = Math.max(1, stage.clientWidth);
  const stageH = Math.max(1, stage.clientHeight);
  const rect = computeClosedCoverRect(stageW, stageH);

  activeReturnWarm = !!(
    host && warmReattachHook?.(host, album.id, stageW, stageH)
  );

  const cover = proxy.querySelector<HTMLImageElement>("[data-vt-slot='cover']");
  const title = proxy.querySelector<HTMLElement>("[data-vt-slot='title']");
  const genre = proxy.querySelector<HTMLElement>("[data-vt-slot='genre']");
  const date = proxy.querySelector<HTMLElement>("[data-vt-slot='date']");

  if (cover) {
    cover.src = album.coverUrl;
    cover.alt = `Cover art for ${album.title}`;
    cover.style.left = `${rect.left}px`;
    cover.style.top = `${rect.top}px`;
    cover.style.width = `${rect.width}px`;
    cover.style.height = `${rect.height}px`;
    cover.style.viewTransitionName = `music-cover-${album.id}`;
  }
  if (title) {
    title.textContent = album.title;
    title.style.viewTransitionName = `music-title-${album.id}`;
  }
  if (genre) {
    genre.textContent = album.genre.join(", ");
    genre.style.viewTransitionName = `music-genre-${album.id}`;
  }
  if (date) {
    date.textContent = album.dateLabel;
    date.style.viewTransitionName = `music-date-${album.id}`;
  }

  const caption = document.querySelector<HTMLElement>("[data-cd-caption]");
  if (caption) caption.style.visibility = "hidden";

  if (host) {
    host.style.opacity = activeReturnWarm ? "1" : "0";
    host.style.transition = "";
  }

  proxy.style.opacity = "1";
  proxy.style.transition = "";
  proxy.classList.remove("hidden");

  const isWarm = activeReturnWarm;
  const finishPromise = returnFinished;
  finishPromise.then(() => {
    if (gen !== navGen || activeReturnId !== id) return;
    const curCaption = document.querySelector<HTMLElement>("[data-cd-caption]");
    if (curCaption) curCaption.style.visibility = "";

    const curProxy = document.getElementById("music-vt-proxy");
    if (curProxy) {
      const proxyCaption = curProxy.querySelector<HTMLElement>(
        "[data-vt-caption-wrap]",
      );
      if (proxyCaption) proxyCaption.style.visibility = "hidden";
      for (const el of curProxy.querySelectorAll<HTMLElement>(
        "[data-vt-slot]",
      )) {
        el.style.viewTransitionName = "";
      }
    }

    if (isWarm) {
      activeReturnId = null;
      activeReturnWarm = false;
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch {}
      if (curProxy) {
        curProxy.style.transition = "opacity 90ms ease-out";
        curProxy.style.opacity = "0";
        window.clearTimeout(fallbackCleanupTimer);
        fallbackCleanupTimer = window.setTimeout(() => {
          if (gen === navGen) clearProxy();
        }, 100);
      } else {
        clearProxy();
      }
      return;
    }

    window.clearTimeout(fallbackCleanupTimer);
    fallbackCleanupTimer = window.setTimeout(() => {
      if (gen !== navGen) return;
      activeReturnId = null;
      clearProxy();
    }, 2500);
  });
}

export function registerOutgoingMusicTransition(
  fn: ((targetId: string) => void) | null,
) {
  outgoingHook = fn;
}

export function registerWarmSceneReattach(fn: WarmReturnHook) {
  warmReattachHook = fn;
}

export function consumeReturningMusicId(): string | null {
  if (activeReturnId) return activeReturnId;
  if (activeColdEnter || activeReturnWarm) return null;
  try {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (saved) {
      sessionStorage.removeItem(STORAGE_KEY);
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function waitForColdReturnTransition(): Promise<void> | null {
  if (activeReturnWarm) return null;
  if (!activeReturnId && !activeColdEnter) return null;
  const finishPromise = returnFinished;
  return finishPromise.then(
    () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
  );
}

export function markReturningCdReady(id: string | null) {
  const gen = navGen;

  if (activeColdEnter) {
    activeColdEnter = false;
    const finishPromise = returnFinished;
    finishPromise.then(() => {
      if (gen !== navGen) return;
      const host = document.querySelector<HTMLElement>("[data-cd-canvas-host]");
      if (host) {
        host.style.transition = "opacity 220ms ease-out";
        host.style.opacity = "1";
      }
      window.clearTimeout(fallbackCleanupTimer);
      fallbackCleanupTimer = window.setTimeout(() => {
        if (gen === navGen) clearProxy();
      }, 240);
    });
    return;
  }

  if (!id || activeReturnId !== id || activeReturnWarm) return;
  const finishPromise = returnFinished;
  activeReturnId = null;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }

  finishPromise.then(() => {
    if (gen !== navGen) return;
    const caption = document.querySelector<HTMLElement>("[data-cd-caption]");
    if (caption) caption.style.visibility = "";

    const host = document.querySelector<HTMLElement>("[data-cd-canvas-host]");
    if (host) {
      host.style.transition = "opacity 220ms ease-out";
      host.style.opacity = "1";
    }

    const proxy = document.getElementById("music-vt-proxy");
    if (!proxy || proxy.classList.contains("hidden")) {
      clearProxy();
      return;
    }

    const proxyCaption = proxy.querySelector<HTMLElement>(
      "[data-vt-caption-wrap]",
    );
    if (proxyCaption) proxyCaption.style.visibility = "hidden";

    for (const el of proxy.querySelectorAll<HTMLElement>("[data-vt-slot]")) {
      el.style.viewTransitionName = "";
    }
    proxy.style.transition = "opacity 120ms ease-out 160ms";
    proxy.style.opacity = "0";

    window.clearTimeout(fallbackCleanupTimer);
    fallbackCleanupTimer = window.setTimeout(() => {
      if (gen === navGen) clearProxy();
    }, 300);
  });
}

export function initMusicViewTransitions() {
  if (initialized || typeof document === "undefined") return;
  initialized = true;

  document.addEventListener("astro:before-preparation", (event) => {
    const e = event as AstroNavigationEvent;
    navGen++;
    window.clearTimeout(fallbackCleanupTimer);
    fallbackCleanupTimer = undefined;

    const fromAlbum = matchAlbumId(e.from.pathname);
    const toAlbum = matchAlbumId(e.to.pathname);
    const fromList = isMusicListPath(e.from.pathname);
    const toList = isMusicListPath(e.to.pathname);

    if (fromList && toAlbum) {
      saveLastId(toAlbum);
      outgoingTargetId = toAlbum;
      pendingReturnId = null;
      pendingEnterMusic = false;
    } else if (fromAlbum && toList) {
      saveLastId(fromAlbum);
      pendingReturnId = fromAlbum;
      pendingEnterMusic = false;
      outgoingTargetId = null;

      if (e.loader) {
        const origLoader = e.loader;
        const coverUrl = document.querySelector<HTMLElement>(
          "[data-music-cover-url]",
        )?.dataset.musicCoverUrl;
        e.loader = async () => {
          await origLoader();
          const img = new Image();
          if (!coverUrl) return;
          img.src = coverUrl;
          await img.decode().catch(() => {});
        };
      }
    } else if (!fromList && toList) {
      outgoingTargetId = null;
      pendingReturnId = null;
      pendingEnterMusic = true;
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch {}
    } else {
      outgoingTargetId = null;
      pendingReturnId = null;
      pendingEnterMusic = false;
    }
  });

  document.addEventListener("astro:after-preparation", () => {
    if (outgoingTargetId && outgoingHook) {
      outgoingHook(outgoingTargetId);
    }
    outgoingTargetId = null;
  });

  document.addEventListener("astro:before-swap", (event) => {
    const e = event as AstroNavigationEvent;
    if (pendingReturnId || pendingEnterMusic) {
      returnFinished = e.viewTransition
        ? e.viewTransition.finished.catch(() => {})
        : Promise.resolve();
    }
  });

  document.addEventListener("astro:after-swap", () => {
    const gen = navGen;
    if (pendingReturnId && isMusicListPath(window.location.pathname)) {
      activeReturnId = pendingReturnId;
      activeColdEnter = false;
      pendingReturnId = null;
      pendingEnterMusic = false;
      mountReturnProxy(activeReturnId, gen);
    } else if (pendingEnterMusic && isMusicListPath(window.location.pathname)) {
      activeReturnId = null;
      pendingReturnId = null;
      pendingEnterMusic = false;
      mountEnterFromOtherPage(gen);
    } else {
      pendingReturnId = null;
      pendingEnterMusic = false;
      activeReturnId = null;
      activeColdEnter = false;
      activeReturnWarm = false;
    }
  });
}
