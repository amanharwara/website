import { For, Show, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import * as THREE from "three";
import { createCdCaseObject, createStudioLights, type CdCaseObject } from "./cd-mesh";
import { computeFlowPose3D } from "./cd-flow-math";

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

  const [activeIndex, setActiveIndex] = createSignal(initialIndex);
  const [open, setOpen] = createSignal(false);
  const [hoveredIndex, setHoveredIndex] = createSignal<number | null>(null);
  const [webglFailed, setWebglFailed] = createSignal(false);

  const activeAlbum = createMemo(() => props.items[activeIndex()]);

  let stageRef: HTMLDivElement | undefined;
  let canvasRef: HTMLCanvasElement | undefined;

  let currentPos = initialIndex;
  let targetPos = initialIndex;
  let currentOpen = 0;
  let targetOpen = 0;
  let pointerRx = 0;
  let pointerRy = 0;
  let currentRx = 0;
  let currentRy = 0;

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

  function goTo(index: number) {
    const clamped = Math.max(0, Math.min(maxIndex(), index));
    if (clamped !== activeIndex() && open()) {
      setOpen(false);
      targetOpen = 0;
    }
    targetPos = clamped;
  }

  function toggleOpen() {
    const next = !open();
    setOpen(next);
    targetOpen = next ? 1 : 0;
    targetPos = activeIndex();
    if (next) {
      pointerRx = 0;
      pointerRy = 0;
    }
  }

  function formatDate(date: string) {
    return new Date(date).toLocaleDateString("en-US", { dateStyle: "long" });
  }

  onMount(() => {
    if (!canvasRef || !stageRef) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvasRef,
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 2.5, 0.1, 30);
    camera.position.set(0, 0.06, 3.65);

    const shared = createStudioLights(scene, renderer);
    const cases: CdCaseObject[] = props.items.map((item, idx) => {
      const cd = createCdCaseObject(item, idx, shared);
      scene.add(cd.root);
      return cd;
    });

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const hoverLift = new Float32Array(cases.length);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    let compact = window.innerWidth < 640;

    const resize = () => {
      if (!stageRef) return;
      const w = Math.max(1, stageRef.clientWidth);
      const h = Math.max(1, stageRef.clientHeight);
      compact = w < 640;
      camera.aspect = w / h;
      // Pull camera slightly further back on narrow mobile viewports so the full case fits
      camera.position.z = compact ? 4.25 : 3.65;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(stageRef);

    function pickCdAt(clientX: number, clientY: number): number | null {
      if (!canvasRef) return null;
      const rect = canvasRef.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(
        cases.filter((c) => c.root.visible).map((c) => c.root),
        true
      );
      for (const hit of hits) {
        const idx = hit.object.userData.cdIndex;
        if (typeof idx === "number") return idx;
      }
      return null;
    }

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
      const atStart = targetPos <= 0.01 && currentPos <= 0.05 && dir < 0;
      const atEnd =
        targetPos >= maxIndex() - 0.01 && currentPos >= maxIndex() - 0.05 && dir > 0;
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

      const pxPerCard = compact ? 165 : 220;
      targetPos = Math.max(0, Math.min(maxIndex(), targetPos + px / pxPerCard));
      wheelCarry += px;

      window.clearTimeout(snapTimer);
      snapTimer = window.setTimeout(() => {
        let snapped = Math.round(targetPos);
        if (snapped === activeIndex() && Math.abs(wheelCarry) > 28) {
          snapped = Math.max(
            0,
            Math.min(maxIndex(), activeIndex() + (wheelCarry > 0 ? 1 : -1))
          );
        }
        wheelCarry = 0;
        goTo(snapped);
      }, 120);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      window.clearTimeout(snapTimer);
      isDragging = true;
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      dragStartPos = currentPos;
      dragLastX = e.clientX;
      dragLastTime = performance.now();
      dragVelocity = 0;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isDragging) {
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
        targetPos = Math.max(
          -0.25,
          Math.min(maxIndex() + 0.25, dragStartPos - dx / (compact ? 185 : 250))
        );
        return;
      }

      if (e.pointerType !== "mouse" || !stageRef) return;
      const rect = stageRef.getBoundingClientRect();
      const inside =
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom;
      if (!inside) {
        setHoveredIndex(null);
        pointerRx = 0;
        pointerRy = 0;
        return;
      }

      const hit = pickCdAt(e.clientX, e.clientY);
      setHoveredIndex(hit);
      if (hit === activeIndex() && !open()) {
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        pointerRx = ny * 0.16;
        pointerRy = nx * 0.22;
      } else {
        pointerRx = 0;
        pointerRy = 0;
      }
    };

    const onPointerUp = () => {
      if (!isDragging) return;
      isDragging = false;
      if (dragMoved) {
        suppressClickUntil = Date.now() + 260;
        goTo(Math.round(targetPos - dragVelocity * 0.45));
      }
      dragMoved = false;
    };

    const onClick = (e: MouseEvent) => {
      if (Date.now() < suppressClickUntil) return;
      const hit = pickCdAt(e.clientX, e.clientY);
      if (hit === null) return;
      if (hit !== activeIndex() || Math.abs(currentPos - hit) > 0.15) {
        goTo(hit);
      } else {
        toggleOpen();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    stageRef.addEventListener("wheel", onWheel, { passive: false });
    stageRef.addEventListener("pointerdown", onPointerDown);
    stageRef.addEventListener("click", onClick);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);

    let rafId = 0;
    let lastTime = performance.now();

    const animate = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const reduced = reducedMotion.matches;
      const posDamp = reduced ? 1 : 1 - Math.exp(-(isDragging ? 24 : 11) * dt);
      const openDamp = reduced ? 1 : 1 - Math.exp(-9 * dt);
      const tiltDamp = reduced ? 1 : 1 - Math.exp(-10 * dt);

      currentPos += (targetPos - currentPos) * posDamp;
      currentOpen += (targetOpen - currentOpen) * openDamp;
      currentRx += (pointerRx - currentRx) * tiltDamp;
      currentRy += (pointerRy - currentRy) * tiltDamp;

      const nearest = Math.max(0, Math.min(maxIndex(), Math.round(currentPos)));
      if (nearest !== activeIndex()) {
        setActiveIndex(nearest);
        if (open()) {
          setOpen(false);
          targetOpen = 0;
        }
      }

      const hovered = hoveredIndex();
      for (let i = 0; i < cases.length; i++) {
        const cd = cases[i];
        const pose = computeFlowPose3D(i - currentPos, currentOpen, compact);
        cd.root.visible = pose.visible;
        if (!pose.visible) continue;

        const wantLift = hovered === i && i !== nearest && currentOpen < 0.1 ? 0.09 : 0;
        hoverLift[i] += (wantLift - hoverLift[i]) * tiltDamp;

        const isFocused = i === nearest && Math.abs(i - currentPos) < 0.2;
        const tiltWeight = isFocused ? Math.max(0, 1 - currentOpen * 2) : 0;

        cd.root.position.set(pose.x, pose.y + hoverLift[i], pose.z);
        cd.root.rotation.set(
          pose.rotX + currentRx * tiltWeight,
          pose.rotY + currentRy * tiltWeight,
          0
        );
        cd.root.scale.setScalar(pose.scale);
        cd.lidPivot.rotation.y = pose.lidAngle;
        cd.setDim(pose.dim);

        if (isFocused && currentOpen > 0.25 && !reduced) {
          cd.disc.rotation.z -= dt * 0.45;
        }
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);

    onCleanup(() => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(snapTimer);
      ro.disconnect();
      document.removeEventListener("keydown", onKeyDown);
      stageRef?.removeEventListener("wheel", onWheel);
      stageRef?.removeEventListener("pointerdown", onPointerDown);
      stageRef?.removeEventListener("click", onClick);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      cases.forEach((c) => c.dispose());
      shared.dispose();
      renderer.dispose();
    });
  });

  return (
    <div>
      <Show
        when={!webglFailed()}
        fallback={
          <div class="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-3">
            <For each={props.items}>
              {(album) => (
                <a href={`/music/${album.id}`} class="block">
                  <img
                    src={`/assets/music/${album.id}.webp`}
                    alt={`Cover art for ${album.title}`}
                    class="aspect-square w-full"
                  />
                  <div class="mt-3 text-xl font-medium">{album.title}</div>
                </a>
              )}
            </For>
          </div>
        }
      >
        <div
          ref={stageRef}
          class="relative h-[320px] w-full select-none touch-pan-y sm:h-[370px] lg:h-[410px]"
          style={{
            cursor: hoveredIndex() !== null ? "pointer" : "grab",
          }}
        >
          <canvas ref={canvasRef} class="block h-full w-full" />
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

          <div class="inline-flex items-center gap-2 px-1" role="tablist" aria-label="Albums">
            <For each={props.items}>
              {(album, index) => (
                <button
                  type="button"
                  role="tab"
                  aria-label={`Select ${album.title}`}
                  aria-selected={index() === activeIndex()}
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
      </Show>
    </div>
  );
}
