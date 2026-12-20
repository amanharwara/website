import {
  For,
  Show,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
} from "solid-js";
import { Object3D, Raycaster, Vector2, Vector3 } from "three";
import { type CdCaseObject } from "./cd-mesh";
import { acquireCdScene } from "./cd-scene-cache";
import TrackWaveform from "./TrackWaveform";
import { computeFlowPose3D, shortestDelta, wrapIndex } from "./cd-flow-math";
import {
  consumeReturningMusicId,
  markReturningCdReady,
  registerOutgoingMusicTransition,
  waitForColdReturnTransition,
} from "./music-view-transition";

export interface MusicAlbum {
  id: string;
  title: string;
  date: string;
  genre: string[];
  accent: string;
  coverUrl: string;
  tracklist: { name: string; link: string; length: string; waveform?: string }[];
}

interface CdFlowProps {
  items: MusicAlbum[];
}

export default function CdFlow(props: CdFlowProps) {
  const count = () => props.items.length;
  const initialIndex = Math.min(2, props.items.length - 1);

  const [activeIndex, setActiveIndex] = createSignal(initialIndex);
  const [open, setOpen] = createSignal(false);
  const [textOpacity, setTextOpacity] = createSignal(1);
  const [hoveredIndex, setHoveredIndex] = createSignal<number | null>(null);
  const [webglFailed, setWebglFailed] = createSignal(false);

  const activeAlbum = createMemo(() => props.items[activeIndex()]);

  let stageRef: HTMLDivElement | undefined;
  let tracklistRef: HTMLOListElement | undefined;
  let canvasHostRef: HTMLDivElement | undefined;
  let outgoingCoverRef: HTMLImageElement | undefined;
  let titleRef: HTMLAnchorElement | undefined;
  let genreRef: HTMLDivElement | undefined;
  let dateRef: HTMLDivElement | undefined;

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
  let wheelStartPos: number | null = null;
  let wakeRender: (() => void) | null = null;

  function clearWheelSnap() {
    window.clearTimeout(snapTimer);
    snapTimer = undefined;
    wheelCarry = 0;
    wheelStartPos = null;
  }

  function stepBy(delta: number) {
    clearWheelSnap();
    if (delta !== 0 && open()) {
      setOpen(false);
      targetOpen = 0;
    }
    targetPos = Math.round(targetPos) + delta;
    wakeRender?.();
  }

  function goToIndex(index: number) {
    const step = shortestDelta(index, Math.round(targetPos), count());
    stepBy(step);
  }

  function toggleOpen() {
    clearWheelSnap();
    const next = !open();
    setOpen(next);
    targetOpen = next ? 1 : 0;
    targetPos = Math.round(currentPos);
    if (next) {
      pointerRx = 0;
      pointerRy = 0;
    }
    wakeRender?.();
  }

  function formatDate(date: string) {
    return new Date(date).toLocaleDateString("en-US", { dateStyle: "long" });
  }

  onMount(() => {
    if (!canvasHostRef || !stageRef) return;

    const returningId = consumeReturningMusicId();
    if (returningId) {
      const savedIdx = props.items.findIndex((item) => item.id === returningId);
      if (savedIdx >= 0) {
        currentPos = savedIdx;
        targetPos = savedIdx;
        setActiveIndex(savedIdx);
      }
    }

    let disposed = false;
    let teardownControls: (() => void) | undefined;

    const waitCold = waitForColdReturnTransition();

    const initScene = () => {
      if (disposed || !canvasHostRef || !stageRef) return;

      const focusTargetId =
        returningId ?? props.items[initialIndex]?.id ?? null;
      let focusCoverLoaded = false;
      let readyNotified = false;

      const cached = acquireCdScene(props.items, currentPos, (loadedId) => {
        if (focusTargetId && loadedId === focusTargetId) {
          focusCoverLoaded = true;
        }
        wakeRender?.();
      });

      if (!cached) {
        setWebglFailed(true);
        if (waitCold) markReturningCdReady(returningId);
        return;
      }

      const { canvas, renderer, scene, camera, cases } = cached;
      if (canvas.parentElement !== canvasHostRef) {
        canvasHostRef.appendChild(canvas);
      }

      if (focusTargetId) {
        const focusCase = cases.find((c) => c.id === focusTargetId);
        if (focusCase?.isCoverLoaded()) focusCoverLoaded = true;
      }

      const raycaster = new Raycaster();
      const pointerNdc = new Vector2();
      const hoverLift = new Float32Array(cases.length);
      const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      );

      let compact = window.innerWidth < 1024;
      let rafId = 0;
      let lastTime = performance.now();
      // Keep each pair of textures fixed during a spin, even under key repeat.
      let pendingSteps = 0;
      let spin: {
        from: number;
        to: number;
        steps: number;
        startAngle: number;
        progress: number;
        mix: number;
      } | undefined;

      const requestRender = () => {
        if (disposed || rafId !== 0) return;
        lastTime = performance.now();
        rafId = requestAnimationFrame(animate);
      };
      wakeRender = requestRender;

      cached.setContextLostHandler(() => {
        teardownControls?.();
        teardownControls = undefined;
        setWebglFailed(true);
      });

      const resize = () => {
        if (!stageRef) return;
        compact = window.innerWidth < 1024;
        cached.resize(stageRef.clientWidth, stageRef.clientHeight);
        requestRender();
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(stageRef);

      function pickCdAt(clientX: number, clientY: number): number | null {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return null;
        pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(
          cases.filter((c) => c.root.visible).map((c) => c.root),
          true,
        );
        for (const hit of hits) {
          let obj: Object3D | null = hit.object;
          let hidden = false;
          while (obj) {
            if (!obj.visible) {
              hidden = true;
              break;
            }
            obj = obj.parent;
          }
          if (hidden) continue;
          const idx = hit.object.userData.cdIndex;
          if (typeof idx === "number") return idx;
        }
        return null;
      }

      function selectDisc(index: number) {
        if (index === activeIndex()) return;
        currentPos = targetPos = index;
        setActiveIndex(index);
        tracklistRef?.scrollTo(0, 0);
      }

      function requestedDisc() {
        return wrapIndex((spin?.from ?? activeIndex()) + pendingSteps, cases.length);
      }

      function finishSpin() {
        selectDisc(requestedDisc());
        pendingSteps = 0;
        spin = undefined;
        setTextOpacity(1);
      }

      function advanceSpin(dt: number) {
        if (!open() || reducedMotion.matches) {
          finishSpin();
          return;
        }
        if (currentOpen < 1) return;

        if (!spin) {
          const from = activeIndex();
          const requested = requestedDisc();
          if (requested === from) {
            pendingSteps = 0;
            return;
          }
          if (!cases[requested].isCoverLoaded()) {
            void cases[requested].loadCover();
            return;
          }
          const angle = cases[from].discSpin.rotation.z;
          spin = {
            from, to: requested, steps: pendingSteps,
            startAngle: Math.atan2(Math.sin(angle), Math.cos(angle)),
            progress: 0, mix: 0,
          };
        }

        // Reverse the current blend when the user navigates back to its start.
        const forward = Math.sign(pendingSteps) === Math.sign(spin.steps);
        const step = dt / 0.44;
        const p = Math.max(0, Math.min(1, spin.progress + (forward ? step : -step)));
        spin.progress = p;
        spin.mix = (1 - Math.cos(Math.PI * p)) / 2;
        selectDisc(p < 0.5 ? spin.from : spin.to);
        setTextOpacity(Math.cos(Math.PI * p) ** 2);

        // Right spins clockwise. Land upright regardless of the initial idle angle.
        const endAngle = -Math.sign(spin.steps) * Math.PI * 2;
        cases[activeIndex()].discSpin.rotation.z =
          spin.startAngle + (endAngle - spin.startAngle) * spin.mix;
        if (p === 0 || p === 1) {
          if (p === 1) pendingSteps -= spin.steps;
          spin = undefined;
        }
      }

      const onKeyDown = (e: KeyboardEvent) => {
        // Never hijack browser shortcuts (e.g. Alt+Left/Right history nav)
        if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;

        if (e.key === "Escape" && open()) {
          e.preventDefault();
          setOpen(false);
          targetOpen = 0;
          requestRender();
          stageRef?.focus();
          return;
        }

        const target = e.target as HTMLElement | null;
        const carouselFocus =
          !target ||
          target === document.body ||
          target === document.documentElement ||
          stageRef?.contains(target);
        if ((e.key === "Enter" && carouselFocus) || (e.key === " " && target === stageRef)) {
          e.preventDefault();
          if (e.repeat) return;
          if (e.key === "Enter" && open()) {
            // Honor the last arrow press even before the artwork finishes blending.
            finishSpin();
            titleRef?.click();
          } else {
            toggleOpen();
          }
          return;
        }

        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        if (!carouselFocus && !(open() && target?.closest("[data-cd-tracklist], [data-cd-caption]"))) return;

        e.preventDefault();
        const direction = e.key === "ArrowRight" ? 1 : -1;
        if (!open()) {
          stepBy(direction);
          return;
        }

        if (tracklistRef?.contains(target)) stageRef?.focus({ preventScroll: true });
        pendingSteps += direction;
        if (reducedMotion.matches) finishSpin();
        requestRender();
      };

      const onWheel = (e: WheelEvent) => {
        // Preserve browser pinch / Ctrl+wheel zoom and ignore wheel while open
        if (open() || e.ctrlKey || e.metaKey) return;
        const isHoriz = Math.abs(e.deltaX) > Math.abs(e.deltaY);
        const raw = isHoriz ? e.deltaX : e.deltaY;
        if (Math.abs(raw) < 0.5) return;

        e.preventDefault();

        const dir = raw > 0 ? 1 : -1;
        const scale = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 240 : 1;
        const px = raw * scale;
        const discreteWheel =
          !isHoriz &&
          e.deltaX === 0 &&
          (e.deltaMode !== 0 ||
            (Math.abs(px) >= 85 && Math.abs(px) % 10 === 0));

        if (discreteWheel) {
          stepBy(dir);
          return;
        }

        if (wheelStartPos === null) {
          wheelStartPos = Math.round(targetPos);
        }

        const pxPerCard = compact ? 165 : 220;
        targetPos += px / pxPerCard;
        wheelCarry += px;
        requestRender();

        window.clearTimeout(snapTimer);
        snapTimer = window.setTimeout(() => {
          let snapped = Math.round(targetPos);
          if (
            wheelStartPos !== null &&
            snapped === wheelStartPos &&
            Math.abs(wheelCarry) > 28
          ) {
            snapped += wheelCarry > 0 ? 1 : -1;
          }
          clearWheelSnap();
          targetPos = snapped;
          requestRender();
        }, 120);
      };

      const onPointerDown = (e: PointerEvent) => {
        if (open()) return;
        if (e.pointerType === "mouse" && e.button !== 0) return;
        clearWheelSnap();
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
          const now = performance.now();
          dragVelocity =
            (e.clientX - dragLastX) / Math.max(1, now - dragLastTime);
          dragLastX = e.clientX;
          dragLastTime = now;
          targetPos = dragStartPos - dx / (compact ? 185 : 250);
          requestRender();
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
          if (hoveredIndex() !== null || pointerRx !== 0 || pointerRy !== 0) {
            setHoveredIndex(null);
            pointerRx = 0;
            pointerRy = 0;
            requestRender();
          }
          return;
        }

        const hit = pickCdAt(e.clientX, e.clientY);
        if (hit !== hoveredIndex()) {
          setHoveredIndex(hit);
          requestRender();
        }
        if (hit === activeIndex() && !reducedMotion.matches) {
          const nx = (e.clientX - rect.left) / rect.width - 0.5;
          const ny = (e.clientY - rect.top) / rect.height - 0.5;
          pointerRx = ny * 0.16;
          pointerRy = nx * 0.22;
          requestRender();
        } else if (pointerRx !== 0 || pointerRy !== 0) {
          pointerRx = 0;
          pointerRy = 0;
          requestRender();
        }
      };

      const onPointerUp = () => {
        if (!isDragging) return;
        isDragging = false;
        if (dragMoved) {
          suppressClickUntil = Date.now() + 260;
          targetPos = Math.round(targetPos - dragVelocity * 0.45);
          requestRender();
        }
        dragMoved = false;
      };

      const onClick = (e: MouseEvent) => {
        if (Date.now() < suppressClickUntil) return;
        const hit = pickCdAt(e.clientX, e.clientY);
        if (hit === null) return;
        const delta = shortestDelta(hit, currentPos, count());
        if (hit !== activeIndex() || Math.abs(delta) > 0.15) {
          goToIndex(hit);
        } else {
          toggleOpen();
        }
      };

      const projectCoverRect = (cd: CdCaseObject) => {
        if (!stageRef) return null;
        const w = stageRef.clientWidth;
        const h = stageRef.clientHeight;
        if (!w || !h) return null;
        camera.updateMatrixWorld();

        const useDisc = currentOpen > 0.5 && cd.discGroup.visible;
        const targetObj = useDisc ? cd.discGroup : cd.caseGroup;
        targetObj.updateWorldMatrix(true, false);

        const cx = useDisc ? 0 : 0.08;
        const half = useDisc ? 0.575 : 0.6;
        const z = useDisc ? 0 : 0.04;
        const corners = [
          new Vector3(cx - half, half, z),
          new Vector3(cx + half, half, z),
          new Vector3(cx - half, -half, z),
          new Vector3(cx + half, -half, z),
        ];
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const p of corners) {
          p.applyMatrix4(targetObj.matrixWorld).project(camera);
          const sx = ((p.x + 1) / 2) * w;
          const sy = ((1 - p.y) / 2) * h;
          if (sx < minX) minX = sx;
          if (sx > maxX) maxX = sx;
          if (sy < minY) minY = sy;
          if (sy > maxY) maxY = sy;
        }
        return {
          left: minX,
          top: minY,
          width: maxX - minX,
          height: maxY - minY,
        };
      };

      registerOutgoingMusicTransition((targetId) => {
        const cd = cases.find((c) => c.id === targetId);
        if (cd && outgoingCoverRef) {
          const rect = projectCoverRect(cd);
          if (rect) {
            outgoingCoverRef.src = props.items.find(
              (item) => item.id === targetId,
            )!.coverUrl;
            outgoingCoverRef.style.left = `${rect.left}px`;
            outgoingCoverRef.style.top = `${rect.top}px`;
            outgoingCoverRef.style.width = `${rect.width}px`;
            outgoingCoverRef.style.height = `${rect.height}px`;
            outgoingCoverRef.style.opacity = "1";
            outgoingCoverRef.style.viewTransitionName = `music-cover-${targetId}`;
          }
        }
        if (titleRef)
          titleRef.style.viewTransitionName = `music-title-${targetId}`;
        if (genreRef)
          genreRef.style.viewTransitionName = `music-genre-${targetId}`;
        if (dateRef)
          dateRef.style.viewTransitionName = `music-date-${targetId}`;
      });

      document.addEventListener("keydown", onKeyDown);
      stageRef.addEventListener("wheel", onWheel, { passive: false });
      stageRef.addEventListener("pointerdown", onPointerDown);
      stageRef.addEventListener("click", onClick);
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerUp);

      function animate(now: number) {
        rafId = 0;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        const reduced = reducedMotion.matches;
        if (pendingSteps || spin) advanceSpin(dt);
        const posDamp = reduced
          ? 1
          : 1 - Math.exp(-(isDragging ? 24 : 11) * dt);
        const tiltDamp = reduced ? 1 : 1 - Math.exp(-10 * dt);

        if (Math.abs(targetPos - currentPos) < 0.0005 && !isDragging) {
          currentPos = targetPos;
        } else {
          currentPos += (targetPos - currentPos) * posDamp;
        }

        if (reduced) {
          currentOpen = targetOpen;
          currentRx = 0;
          currentRy = 0;
        } else {
          if (currentOpen !== targetOpen) {
            const step = dt / 0.66;
            if (currentOpen < targetOpen) {
              currentOpen = Math.min(targetOpen, currentOpen + step);
            } else {
              currentOpen = Math.max(targetOpen, currentOpen - step);
            }
          }
          currentRx =
            Math.abs(pointerRx - currentRx) < 0.0005
              ? pointerRx
              : currentRx + (pointerRx - currentRx) * tiltDamp;
          currentRy =
            Math.abs(pointerRy - currentRy) < 0.0005
              ? pointerRy
              : currentRy + (pointerRy - currentRy) * tiltDamp;
        }

        const nearest = wrapIndex(currentPos, cases.length);
        if (nearest !== activeIndex()) {
          setActiveIndex(nearest);
          if (open()) {
            setOpen(false);
            targetOpen = 0;
          }
        }

        const hovered = hoveredIndex();
        let anyLiftMoving = false;
        let discSpinning = false;

        for (let i = 0; i < cases.length; i++) {
          const cd = cases[i];
          const delta = shortestDelta(i, currentPos, cases.length);
          if (Math.abs(delta) <= 3.5 && focusCoverLoaded) void cd.loadCover();
          const pose = computeFlowPose3D(delta, currentOpen, compact);
          cd.root.visible = pose.visible;
          if (!pose.visible) continue;

          const wantLift =
            !reduced && hovered === i && i !== nearest && currentOpen < 0.1
              ? 0.09
              : 0;
          if (Math.abs(wantLift - hoverLift[i]) < 0.0005) {
            hoverLift[i] = wantLift;
          } else {
            hoverLift[i] += (wantLift - hoverLift[i]) * tiltDamp;
            anyLiftMoving = true;
          }

          const isFocused = i === nearest && Math.abs(delta) < 0.2;
          const closedTilt = isFocused ? Math.max(0, 1 - currentOpen * 2) : 0;
          const discTilt = isFocused
            ? Math.max(0, (currentOpen - 0.5) * 1.4)
            : 0;

          cd.root.position.set(pose.x, pose.y + hoverLift[i], pose.z);
          cd.root.rotation.set(
            pose.rotX + currentRx * closedTilt,
            pose.rotY + currentRy * closedTilt,
            0,
          );
          cd.root.scale.setScalar(pose.scale);

          cd.caseGroup.position.set(
            pose.caseOffsetX,
            pose.caseOffsetY,
            pose.caseOffsetZ,
          );
          cd.caseGroup.rotation.set(0, pose.caseRotY, 0);
          cd.lidPivot.rotation.y = pose.lidAngle;
          cd.setCaseOpacity(pose.caseOpacity);

          cd.discGroup.visible = pose.discVisible;
          if (pose.discVisible) {
            cd.ensureDisc();
            cd.discGroup.position.set(pose.discOffsetX, 0, pose.discOffsetZ);
            cd.discGroup.scale.setScalar(pose.discScale);
            cd.discGroup.rotation.set(
              currentRx * discTilt,
              currentRy * discTilt,
              0,
            );
            // The active mesh changes at halfway. Swap the texture weights with it.
            if (spin && isFocused) {
              const outgoing = i === spin.from;
              const other = cases[outgoing ? spin.to : spin.from];
              cd.setDiscBlend(other.coverTexture, outgoing ? spin.mix : 1 - spin.mix);
            } else {
              cd.setDiscBlend(undefined, 0);
            }
            cd.setDiscShadowOpacity(Math.max(0, (currentOpen - 0.5) / 0.5));
            if (isFocused && currentOpen > 0.45 && !reduced) {
              if (!spin) cd.discSpin.rotation.z -= dt * 0.45;
              discSpinning = true;
            }
          } else {
            cd.setDiscShadowOpacity(0);
          }

          cd.setDim(pose.dim);
        }

        renderer.render(scene, camera);
        if (!readyNotified && focusCoverLoaded) {
          readyNotified = true;
          performance.mark("cd-focused-cover-frame");
          const poster =
            stageRef?.querySelector<HTMLElement>("[data-cd-poster]");
          if (poster) poster.style.opacity = "0";
          markReturningCdReady(returningId);
        }

        const targetRx = reduced ? 0 : pointerRx;
        const targetRy = reduced ? 0 : pointerRy;
        const stillMoving =
          isDragging ||
          currentPos !== targetPos ||
          currentOpen !== targetOpen ||
          currentRx !== targetRx ||
          currentRy !== targetRy ||
          anyLiftMoving ||
          discSpinning;

        if (stillMoving && !disposed) {
          rafId = requestAnimationFrame(animate);
        }
      }

      requestRender();

      teardownControls = () => {
        wakeRender = null;
        cached.setContextLostHandler(null);
        registerOutgoingMusicTransition(null);
        cancelAnimationFrame(rafId);
        rafId = 0;
        clearWheelSnap();
        ro.disconnect();
        document.removeEventListener("keydown", onKeyDown);
        stageRef?.removeEventListener("wheel", onWheel);
        stageRef?.removeEventListener("pointerdown", onPointerDown);
        stageRef?.removeEventListener("click", onClick);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", onPointerUp);
        // Keep the cached WebGL scene paused in memory for instant return from /music/[id]
      };
    };

    if (waitCold) {
      waitCold.then(initScene);
    } else {
      initScene();
    }

    onCleanup(() => {
      disposed = true;
      teardownControls?.();
    });
  });

  return (
    <div>
      <Show
        when={!webglFailed()}
        fallback={
          <div class="mx-auto mt-6 grid w-full max-w-[1100px] grid-cols-1 gap-10 pb-10 sm:grid-cols-2 lg:grid-cols-3 lg:gap-14">
            <For each={props.items}>
              {(album) => (
                <a href={`/music/${album.id}`} class="block">
                  <img
                    src={album.coverUrl}
                    alt={`Cover art for ${album.title}`}
                    class="aspect-square w-full"
                  />
                  <div class="mt-4 text-2xl font-medium">{album.title}</div>
                  <div class="mt-1 text-lg font-medium text-zinc-300">
                    {album.genre[0]}
                  </div>
                  <div class="mt-1 text-zinc-300">{formatDate(album.date)}</div>
                </a>
              )}
            </For>
          </div>
        }
      >
        <div class="relative lg:grid lg:grid-cols-1">
          <div
            aria-hidden="true"
            class="cd-tint pointer-events-none fixed inset-0 -z-1 motion-safe:transition-[opacity,color] motion-safe:duration-[660ms,280ms]"
            style={{ color: activeAlbum()?.accent, opacity: open() ? 0.13 : 0 }}
          />
          <div
            ref={stageRef}
            data-cd-stage=""
            tabIndex={0}
            role="region"
            aria-expanded={open()}
            aria-label={
              open()
                ? `${activeAlbum()?.title ?? ""} disc and tracklist open. Use Left and Right arrows to browse, Enter for the full release, Escape to return to the carousel.`
                : `Music releases carousel, currently showing ${activeAlbum()?.title ?? ""}. Use Left and Right arrows to browse, Enter to open.`
            }
            class="cd-stage relative h-[420px] w-full select-none touch-pan-y rounded-lg focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-pink-400/70 sm:h-[500px] lg:h-[min(64vh,600px)]"
            style={{
              cursor:
                hoveredIndex() !== null
                  ? "pointer"
                  : open()
                    ? "default"
                    : "grab",
            }}
          >
            <div
              ref={canvasHostRef}
              data-cd-canvas-host=""
              class="h-full w-full"
            />
            <img
              data-cd-poster=""
              src={props.items[initialIndex]?.coverUrl}
              alt=""
              aria-hidden="true"
              width="768"
              height="768"
              loading="eager"
              class="cd-poster pointer-events-none absolute object-cover"
            />
            <img
              ref={outgoingCoverRef}
              alt=""
              aria-hidden="true"
              class="pointer-events-none absolute top-0 left-0 block h-px w-px object-cover opacity-0"
            />
          </div>

          {/* Minimal caption: name, genre, and date */}
          <Show when={activeAlbum()}>
            {(album) => (
              <div
                data-cd-caption=""
                aria-live="polite"
                class="mt-4 text-center"
                style={{ opacity: textOpacity() }}
              >
                <a
                  ref={titleRef}
                  href={`/music/${album().id}`}
                  class="inline-block text-2xl font-semibold text-white transition-colors hover:text-pink-300 sm:text-3xl"
                >
                  {album().title}
                </a>
                <div
                  ref={genreRef}
                  class="mx-auto mt-1 w-fit text-base font-medium text-zinc-300"
                >
                  {album().genre.join(", ")}
                </div>
                <div
                  ref={dateRef}
                  class="mx-auto mt-0.5 w-fit text-sm text-zinc-400"
                >
                  {formatDate(album().date)}
                </div>
              </div>
            )}
          </Show>

          {/* On desktop, center the tracklist within the stage row. */}
          <Show when={open() && activeAlbum()}>
            {(album) => (
              <div
                data-cd-tracklist=""
                onWheel={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                class="mt-6 lg:absolute lg:top-1/2 lg:right-4 lg:row-start-1 lg:row-end-2 lg:mt-0 lg:w-[40%] lg:-translate-y-1/2 lg:pl-4"
                style={{
                  opacity: textOpacity(),
                  "--accent": album().accent,
                  animation:
                    "cd-tracklist-in 260ms cubic-bezier(0.22, 1, 0.36, 1) 360ms backwards",
                }}
              >
                <ol
                  ref={tracklistRef}
                  class="max-h-[340px] overflow-y-auto pr-2 lg:max-h-[min(460px,calc(64vh-72px))]"
                  style={{
                    "scrollbar-width": "thin",
                    "scrollbar-color": "rgba(255,255,255,0.2) transparent",
                  }}
                >
                  <For each={album().tracklist}>
                    {(track, i) => (
                      <li class="border-b border-white/[0.08] text-sm">
                        <a
                          href={track.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          class="group flex items-center gap-2 py-2 text-zinc-200 transition-colors hover:text-(--accent) sm:gap-3"
                        >
                          <span class="font-mono text-xs text-zinc-500">
                            {String(i() + 1).padStart(2, "0")}
                          </span>
                          <span class="min-w-0 flex-1">{track.name}</span>
                          {track.waveform && <TrackWaveform levels={track.waveform} compact />}
                          <span class="shrink-0 font-mono text-xs text-zinc-400">
                            {track.length}
                          </span>
                        </a>
                      </li>
                    )}
                  </For>
                </ol>
                <div class="mt-4">
                  <a
                    href={`/music/${album().id}`}
                    class="text-sm font-medium text-pink-400 transition-colors hover:text-pink-300"
                  >
                    Full release →
                  </a>
                </div>
              </div>
            )}
          </Show>
        </div>
      </Show>
    </div>
  );
}
