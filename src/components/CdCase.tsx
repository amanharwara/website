import { Show, createSignal, onCleanup, onMount } from "solid-js";
import * as THREE from "three";
import { createCdCaseObject, createStudioLights } from "./cd-mesh";
import { OPEN_LID_RAD } from "./cd-flow-math";

export interface CdCaseProps {
  id: string;
  title: string;
  date: string;
  tracklist?: { name: string; length: string }[];
  openable?: boolean;
}

export default function CdCase(props: CdCaseProps) {
  const [open, setOpen] = createSignal(false);
  const [webglFailed, setWebglFailed] = createSignal(false);
  let wrapRef: HTMLDivElement | undefined;
  let canvasRef: HTMLCanvasElement | undefined;

  let targetOpen = 0;
  let targetRx = 0;
  let targetRy = 0;

  function toggleOpen() {
    if (!props.openable) return;
    const next = !open();
    setOpen(next);
    targetOpen = next ? 1 : 0;
    if (next) {
      targetRx = 0;
      targetRy = 0;
    }
  }

  onMount(() => {
    if (!canvasRef || !wrapRef) return;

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
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1.136, 0.1, 20);
    camera.position.set(0, 0.04, 3.05);

    const shared = createStudioLights(scene, renderer);
    const cd = createCdCaseObject(props, 0, shared);
    scene.add(cd.root);

    let currentOpen = 0;
    let currentRx = 0;
    let currentRy = 0;
    let rafId = 0;
    let lastTime = performance.now();

    const resize = () => {
      if (!wrapRef) return;
      const w = Math.max(1, wrapRef.clientWidth);
      const h = Math.max(1, wrapRef.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrapRef);

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const animate = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const damp = reducedMotion.matches ? 1 : 1 - Math.exp(-10 * dt);
      currentOpen += (targetOpen - currentOpen) * damp;
      currentRx += (targetRx - currentRx) * damp;
      currentRy += (targetRy - currentRy) * damp;

      // Fit both panels cleanly inside the single-column viewport when opened
      cd.root.position.set(0.45 * currentOpen, 0, -1.65 * currentOpen);
      cd.root.rotation.set(currentRx, currentRy, 0);
      cd.lidPivot.rotation.y = OPEN_LID_RAD * currentOpen;

      if (currentOpen > 0.25 && !reducedMotion.matches) {
        cd.disc.rotation.z -= dt * 0.45;
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);

    onCleanup(() => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      cd.dispose();
      shared.dispose();
      renderer.dispose();
    });
  });

  function handlePointerMove(e: PointerEvent & { currentTarget: HTMLDivElement }) {
    if (e.pointerType !== "mouse" || open()) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    targetRx = ny * 0.24;
    targetRy = nx * 0.32;
  }

  function resetTilt() {
    targetRx = 0;
    targetRy = 0;
  }

  return (
    <div>
      <Show
        when={!webglFailed()}
        fallback={
          <div class="aspect-square bg-zinc-700">
            <img
              src={`/assets/music/${props.id}.webp`}
              alt={`Cover art for ${props.title}`}
              class="h-full w-full"
            />
          </div>
        }
      >
        <div
          ref={wrapRef}
          class="relative w-full aspect-[142/125] select-none"
          classList={{ "cursor-pointer": !!props.openable }}
          onPointerMove={handlePointerMove}
          onPointerLeave={resetTilt}
          onClick={toggleOpen}
        >
          <canvas ref={canvasRef} class="block h-full w-full" />
        </div>

        <Show when={props.openable}>
          <div class="mt-4">
            <button
              type="button"
              aria-expanded={open()}
              onClick={toggleOpen}
              class="inline-flex cursor-pointer items-center gap-2 rounded-sm border border-white/15 bg-white/[0.04] px-3.5 py-1.5 text-sm font-medium text-zinc-200 transition-colors hover:border-white/25 hover:bg-white/[0.08] hover:text-white"
            >
              {open() ? "Close case" : "Open case"}
            </button>
          </div>
        </Show>
      </Show>
    </div>
  );
}
