import { textureLoadOrder } from "./cd-texture-priority";
import {
  NeutralToneMapping,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";
import {
  createCdCaseObject,
  createStudioLights,
  type CdCaseObject,
  type CdMeshInput,
  type CdSharedResources,
} from "./cd-mesh";
import { computeFlowPose3D, getCameraZ, shortestDelta } from "./cd-flow-math";
import { registerWarmSceneReattach } from "./music-view-transition";

export interface CachedCdScene {
  itemsKey: string;
  canvas: HTMLCanvasElement;
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  shared: CdSharedResources;
  cases: CdCaseObject[];
  resize: (stageW: number, stageH: number) => void;
  setContextLostHandler: (fn: (() => void) | null) => void;
}

let cached: CachedCdScene | null = null;
let onContextLostCallback: (() => void) | null = null;
let onCoverLoadCallback: ((id: string) => void) | null = null;

export function makeItemsKey(items: { id: string }[]): string {
  return items.map((i) => i.id).join("|");
}

export function hasCachedCdScene(itemsKey?: string): boolean {
  if (!cached) return false;
  return itemsKey ? cached.itemsKey === itemsKey : true;
}

export function acquireCdScene(
  items: CdMeshInput[],
  initialFocusIndex: number,
  onCoverLoad?: (id: string) => void,
): CachedCdScene | null {
  onCoverLoadCallback = onCoverLoad ?? null;
  const key = makeItemsKey(items);
  if (cached && cached.itemsKey === key) {
    return cached;
  }

  if (cached) {
    cached.cases.forEach((c) => c.dispose());
    cached.shared.dispose();
    cached.renderer.dispose();
    cached = null;
  }

  const canvas = document.createElement("canvas");
  canvas.className = "block h-full w-full";
  canvas.dataset.cdCanvas = "";

  let renderer: WebGLRenderer | null = null;
  let shared: CdSharedResources | null = null;
  let cases: CdCaseObject[] = [];

  try {
    renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
      // Outgoing transitions use a DOM cover; warm returns render synchronously
      // before snapshot capture, so the drawing buffer need not be preserved.
    });

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;

    const scene = new Scene();
    const camera = new PerspectiveCamera(34, 2.5, 0.1, 30);
    camera.position.set(0, 0.06, 3.65);

    shared = createStudioLights(scene, renderer);
    cases = items.map((item, idx) => {
      const cd = createCdCaseObject(item, idx, shared!, () =>
        onCoverLoadCallback?.(item.id),
      );
      scene.add(cd.root);
      return cd;
    });

    const order = textureLoadOrder(items.length, initialFocusIndex);
    const focus = cases[order[0]];
    // Start neighbors only after the focused image is ready, avoiding decode/network contention.
    void focus?.loadCover().then(() => {
      for (const i of order.slice(1)) {
        if (Math.abs(shortestDelta(i, initialFocusIndex, items.length)) <= 3)
          void cases[i].loadCover();
      }
      const idle = () => {
        for (const i of order) {
          void cases[i].loadCover();
          cases[i].prepareSpine();
        }
      };
      if ("requestIdleCallback" in window)
        window.requestIdleCallback(idle, { timeout: 2000 });
      else setTimeout(idle, 500);
    });

    const resize = (stageW: number, stageH: number) => {
      const w = Math.max(1, stageW);
      const h = Math.max(1, stageH);
      camera.aspect = w / h;
      camera.position.z = getCameraZ(w);
      camera.updateProjectionMatrix();
      renderer!.setSize(w, h, false);
    };

    const setContextLostHandler = (fn: (() => void) | null) => {
      onContextLostCallback = fn;
    };

    canvas.addEventListener(
      "webglcontextlost",
      (e) => {
        e.preventDefault();
        if (cached?.canvas === canvas) {
          cached = null;
        }
        onContextLostCallback?.();
      },
      false,
    );

    cached = {
      itemsKey: key,
      canvas,
      renderer,
      scene,
      camera,
      shared,
      cases,
      resize,
      setContextLostHandler,
    };
    registerWarmSceneReattach(attachAndRenderCachedScene);
    return cached;
  } catch {
    cases.forEach((c) => c.dispose());
    shared?.dispose();
    renderer?.dispose();
    return null;
  }
}

/**
 * Synchronously re-attaches the already-warm WebGL canvas inside `astro:after-swap`
 * and renders the focused album frame BEFORE the browser captures the View Transition
 * new-state snapshot — making return navigation near-instant (0ms pop-in).
 */
export function attachAndRenderCachedScene(
  host: HTMLElement,
  focusId: string | null,
  stageW: number,
  stageH: number,
): boolean {
  if (!cached) return false;

  const focusIdx = focusId
    ? cached.cases.findIndex((c) => c.id === focusId)
    : Math.min(2, cached.cases.length - 1);
  if (focusIdx < 0) return false;

  if (cached.canvas.parentElement !== host) {
    host.appendChild(cached.canvas);
  }
  cached.canvas.style.opacity = "1";
  cached.canvas.style.transition = "";

  cached.resize(stageW, stageH);
  const compact = window.innerWidth < 1024;

  for (let i = 0; i < cached.cases.length; i++) {
    const cd = cached.cases[i];
    const delta = shortestDelta(i, focusIdx, cached.cases.length);
    const pose = computeFlowPose3D(delta, 0, compact);
    cd.root.visible = pose.visible;
    if (!pose.visible) continue;

    cd.root.position.set(pose.x, pose.y, pose.z);
    cd.root.rotation.set(pose.rotX, pose.rotY, 0);
    cd.root.scale.setScalar(pose.scale);
    cd.caseGroup.position.set(0, 0, 0);
    cd.caseGroup.rotation.set(0, 0, 0);
    cd.lidPivot.rotation.y = 0;
    cd.setCaseOpacity(1);
    cd.discGroup.visible = false;
    cd.setDiscShadowOpacity(0);
    cd.setDim(pose.dim);
  }

  cached.renderer.render(cached.scene, cached.camera);
  return true;
}
