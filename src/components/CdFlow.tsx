import { For, Show, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import CdCase from "./CdCase";
import { computeFlowCard } from "./cd-flow-math";

export interface MusicAlbum {
  id: string;
  title: string;
  date: string;
  genre: string[];
  description: string;
  tracklist: { name: string; link: string; length: string }[];
}

interface CdFlowProps {
  items: MusicAlbum[];
}

export default function CdFlow(props: CdFlowProps) {
  const maxIndex = () => Math.max(0, props.items.length - 1);
  const initialIndex = Math.min(2, props.items.length - 1);

  const [pos, setPos] = createSignal(initialIndex);
  const [open, setOpen] = createSignal(false);
  const [openProgress, setOpenProgress] = createSignal(0);
  const [flowing, setFlowing] = createSignal(false);
  const [viewportWidth, setViewportWidth] = createSignal(1280);

  const activeIndex = createMemo(() =>
    Math.max(0, Math.min(maxIndex(), Math.round(pos())))
  );
  const activeAlbum = createMemo(() => props.items[activeIndex()]);

  let stageRef: HTMLDivElement | undefined;
  let targetPos = initialIndex;
  let targetOpen = 0;
  let rafId = 0;
  let lastTime = 0;
  let isDragging = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragStartPos = 0;
  let dragLastX = 0;
  let dragLastTime = 0;
  let dragVelocity = 0;
  let suppressClickUntil = 0;
  let snapTimer: number | undefined;
  let wheelCarry = 0;

  function startLoop() {
    if (rafId) return;
    lastTime = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function tick(now: number) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const prevPos = pos();
    const prevOpen = openProgress();

    const nextPos = reduced
      ? targetPos
      : prevPos + (targetPos - prevPos) * (1 - Math.exp(-(isDragging ? 24 : 11.5) * dt));
    const nextOpen = reduced
      ? targetOpen
      : prevOpen + (targetOpen - prevOpen) * (1 - Math.exp(-9 * dt));

    if (Math.round(nextPos) !== Math.round(prevPos) && open()) {
      setOpen(false);
      targetOpen = 0;
    }

    if (
      !isDragging &&
      Math.abs(targetPos - nextPos) < 0.0008 &&
      Math.abs(targetOpen - nextOpen) < 0.001
    ) {
      setPos(targetPos);
      setOpenProgress(targetOpen);
      setFlowing(false);
      rafId = 0;
      return;
    }

    setPos(nextPos);
    setOpenProgress(nextOpen);
    setFlowing(true);
    rafId = requestAnimationFrame(tick);
  }

  function goTo(index: number) {
    const clamped = Math.max(0, Math.min(maxIndex(), index));
    if (clamped !== activeIndex() && open()) {
      setOpen(false);
      targetOpen = 0;
    }
    targetPos = clamped;
    startLoop();
  }

  function toggleOpen() {
    const next = !open();
    setOpen(next);
    targetOpen = next ? 1 : 0;
    targetPos = activeIndex();
    startLoop();
  }

  function formatDate(date: string) {
    return new Date(date).toLocaleDateString("en-US", { dateStyle: "long" });
  }

  onMount(() => {
    setViewportWidth(window.innerWidth);

    const onResize = () => setViewportWidth(window.innerWidth);

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        goTo(Math.round(targetPos) + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goTo(Math.round(targetPos) - 1);
      }
    };

    const onWheel = (e: WheelEvent) => {
      const isHoriz = Math.abs(e.deltaX) > Math.abs(e.deltaY);
      const raw = isHoriz ? e.deltaX : e.deltaY;
      if (Math.abs(raw) < 0.5) return;

      const dir = raw > 0 ? 1 : -1;
      const atStart = targetPos <= 0.01 && pos() <= 0.05 && dir < 0;
      const atEnd = targetPos >= maxIndex() - 0.01 && pos() >= maxIndex() - 0.05 && dir > 0;
      if (!isHoriz && (atStart || atEnd)) return;

      e.preventDefault();

      const scale = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 240 : 1;
      const px = raw * scale;
      const discreteWheel =
        !isHoriz &&
        e.deltaX === 0 &&
        (e.deltaMode !== 0 || (Math.abs(px) >= 85 && Math.abs(px) % 10 === 0));

      if (discreteWheel) {
        wheelCarry = 0;
        goTo(Math.round(targetPos) + dir);
        return;
      }

      if (open()) {
        setOpen(false);
        targetOpen = 0;
      }

      const pxPerCard = window.innerWidth >= 1024 ? 220 : 165;
      targetPos = Math.max(0, Math.min(maxIndex(), targetPos + px / pxPerCard));
      wheelCarry += px;
      startLoop();

      window.clearTimeout(snapTimer);
      snapTimer = window.setTimeout(() => {
        let snapped = Math.round(targetPos);
        if (snapped === activeIndex() && Math.abs(wheelCarry) > 28) {
          snapped = Math.max(0, Math.min(maxIndex(), activeIndex() + (wheelCarry > 0 ? 1 : -1)));
        }
        wheelCarry = 0;
        goTo(snapped);
      }, 120);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      if (!dragMoved && Math.abs(dx) < 6) return;
      if (!dragMoved && Math.abs(dy) > Math.abs(dx)) {
        isDragging = false;
        return;
      }

      dragMoved = true;
      if (open()) {
        setOpen(false);
        targetOpen = 0;
      }
      const now = performance.now();
      dragVelocity = (e.clientX - dragLastX) / Math.max(1, now - dragLastTime);
      dragLastX = e.clientX;
      dragLastTime = now;

      const unit = window.innerWidth >= 1024 ? 260 : 190;
      targetPos = Math.max(-0.25, Math.min(maxIndex() + 0.25, dragStartPos - dx / unit));
      startLoop();
    };

    const onPointerEnd = () => {
      if (!isDragging) return;
      isDragging = false;
      if (dragMoved) {
        suppressClickUntil = Date.now() + 260;
        goTo(Math.round(targetPos - dragVelocity * 0.45));
      }
      dragMoved = false;
    };

    window.addEventListener("resize", onResize);
    document.addEventListener("keydown", onKeyDown);
    stageRef?.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerEnd);
    window.addEventListener("pointercancel", onPointerEnd);

    onCleanup(() => {
      if (rafId) cancelAnimationFrame(rafId);
      window.clearTimeout(snapTimer);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("keydown", onKeyDown);
      stageRef?.removeEventListener("wheel", onWheel);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
    });
  });

  function handlePointerDown(e: PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    window.clearTimeout(snapTimer);
    isDragging = true;
    dragMoved = false;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragStartPos = pos();
    dragLastX = e.clientX;
    dragLastTime = performance.now();
    dragVelocity = 0;
  }

  function handleCardClick(index: number) {
    if (Date.now() < suppressClickUntil) return;
    if (index !== activeIndex() || Math.abs(pos() - index) > 0.15) {
      goTo(index);
    } else {
      toggleOpen();
    }
  }

  return (
    <div class="cd-flow-root">
      <div
        ref={stageRef}
        class="cd-flow-stage"
        data-flowing={flowing() ? "true" : undefined}
        onPointerDown={handlePointerDown}
      >
        <div class="cd-flow-track" role="listbox" aria-label="Music releases">
          <For each={props.items}>
            {(album, index) => {
              const pose = createMemo(() =>
                computeFlowCard(index() - pos(), openProgress(), viewportWidth())
              );
              const isActive = createMemo(() => index() === activeIndex());

              return (
                <div
                  class={`cd-flow-item ${isActive() ? "is-active" : ""}`}
                  role="option"
                  aria-selected={isActive()}
                  aria-label={album.title}
                  style={{
                    transform: pose().transform,
                    opacity: pose().opacity.toFixed(3),
                    "z-index": String(pose().zIndex),
                    "pointer-events": pose().interactive ? "auto" : "none",
                    "--cd-dim": pose().dim.toFixed(3),
                  }}
                >
                  <div class="cd-flow-holder">
                    <CdCase
                      id={album.id}
                      title={album.title}
                      date={album.date}
                      openable={isActive()}
                      show3dEdges
                      eager={index() <= 4}
                      open={isActive() && open()}
                      lidAngle={pose().lidAngle}
                      disableTilt={flowing() || !isActive()}
                      onClick={() => handleCardClick(index())}
                    />
                  </div>
                </div>
              );
            }}
          </For>
        </div>
      </div>

      {/* Compact navigation & Open case controls */}
      <div class="relative z-20 mt-2 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          aria-label="Previous album"
          disabled={activeIndex() === 0}
          onClick={() => goTo(Math.round(targetPos) - 1)}
          class="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm border border-white/12 bg-white/[0.03] text-zinc-300 transition-colors hover:bg-white/[0.09] hover:text-white disabled:cursor-default disabled:opacity-30"
        >
          ‹
        </button>

        <div class="inline-flex items-center gap-2 px-1">
          <For each={props.items}>
            {(album, index) => (
              <button
                type="button"
                aria-label={`Select ${album.title}`}
                aria-current={index() === activeIndex() ? "true" : "false"}
                onClick={() => goTo(index())}
                class={`h-[7px] cursor-pointer rounded-full transition-all duration-200 ${
                  index() === activeIndex()
                    ? "w-5 bg-pink-400"
                    : "w-[7px] bg-white/20 hover:bg-white/45"
                }`}
              />
            )}
          </For>
        </div>

        <button
          type="button"
          aria-label="Next album"
          disabled={activeIndex() === maxIndex()}
          onClick={() => goTo(Math.round(targetPos) + 1)}
          class="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm border border-white/12 bg-white/[0.03] text-zinc-300 transition-colors hover:bg-white/[0.09] hover:text-white disabled:cursor-default disabled:opacity-30"
        >
          ›
        </button>

        <button
          type="button"
          aria-expanded={open()}
          onClick={toggleOpen}
          class="ml-1 inline-flex cursor-pointer items-center gap-2 rounded-sm border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:bg-white/[0.08] hover:text-white"
        >
          {open() ? "Close case" : "Open case"}
        </button>
      </div>

      {/* Active release details */}
      <Show when={activeAlbum()}>
        {(album) => (
          <div class="mt-8 grid grid-cols-1 gap-8 border-t border-white/10 pt-8 lg:grid-cols-12 lg:items-start lg:gap-10">
            <div class="lg:col-span-5">
              <h3 class="text-3xl font-semibold leading-tight text-white">
                {album().title}
              </h3>
              <div class="mt-2 text-base font-medium text-zinc-300">
                {album().genre.join(", ")} ·{" "}
                <span class="font-normal text-zinc-400">
                  {formatDate(album().date)}
                </span>
              </div>
              <Show when={album().description.length > 0}>
                <p class="mt-4 max-w-[48ch] text-sm leading-relaxed text-zinc-300 sm:text-base">
                  {album().description}
                </p>
              </Show>
              <a
                href={`/music/${album().id}`}
                class="mt-6 inline-flex items-center gap-2 text-base font-medium text-pink-400 transition-colors hover:text-pink-300"
              >
                Full release page →
              </a>
            </div>

            <div class="lg:col-span-7">
              <ol class="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
                <For each={album().tracklist.slice(0, 8)}>
                  {(track, i) => (
                    <li class="flex items-baseline justify-between gap-3 border-b border-white/[0.06] py-2.5 text-sm">
                      <a
                        href={track.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="truncate text-zinc-200 transition-colors hover:text-pink-300"
                      >
                        <span class="mr-2 font-mono text-xs text-zinc-500">
                          {String(i() + 1).padStart(2, "0")}
                        </span>
                        {track.name}
                      </a>
                      <span class="shrink-0 font-mono text-xs text-zinc-500">
                        {track.length}
                      </span>
                    </li>
                  )}
                </For>
              </ol>
              <Show when={album().tracklist.length > 8}>
                <div class="mt-2.5 text-xs text-zinc-500">
                  +{album().tracklist.length - 8} more{" "}
                  {album().tracklist.length - 8 === 1 ? "track" : "tracks"} on
                  full release page
                </div>
              </Show>
            </div>
          </div>
        )}
      </Show>
    </div>
  );
}
