import * as THREE from "three";

export interface CdMeshInput {
  id: string;
  title: string;
  date: string;
  tracklist?: { name: string; length: string }[];
}

export interface CdSharedResources {
  envRT: THREE.WebGLRenderTarget;
  loader: THREE.TextureLoader;
  maxAnisotropy: number;
  ribsBump: THREE.CanvasTexture;
  shadowTex: THREE.CanvasTexture;
  trayMat: THREE.MeshStandardMaterial;
  acrylicRimMat: THREE.MeshPhysicalMaterial;
  acrylicFrontMat: THREE.MeshPhysicalMaterial;
  acrylicInnerMat: THREE.MeshPhysicalMaterial;
  spindleMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export interface CdCaseObject {
  id: string;
  index: number;
  root: THREE.Group;
  lidPivot: THREE.Group;
  disc: THREE.Mesh;
  shadow: THREE.Mesh;
  setDim: (dim: number) => void;
  dispose: () => void;
}

const H = 1.25;
const D = 0.1;
const SPINE_W = 0.16;
const LID_W = 1.26;
const HINGE_X = -0.55; // left edge of lid / right edge of spine

function makeRibsTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#505050";
  ctx.fillRect(0, 0, c.width, c.height);

  // Horizontal injection-molded tray ribs between top & bottom hinge blocks
  for (let y = 40; y < 472; y += 6) {
    ctx.fillStyle = "#e8e8e8";
    ctx.fillRect(6, y, 52, 2);
    ctx.fillStyle = "#181818";
    ctx.fillRect(6, y + 2, 52, 3);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function makeShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createRadialGradient(128, 64, 12, 128, 64, 124);
  grad.addColorStop(0, "rgba(0,0,0,0.68)");
  grad.addColorStop(0.55, "rgba(0,0,0,0.24)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);
  return new THREE.CanvasTexture(c);
}

function makeSpineEdgeTexture(title: string, year: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 96;
  c.height = 768;
  const ctx = c.getContext("2d")!;

  ctx.fillStyle = "#15161d";
  ctx.fillRect(0, 0, 96, 768);

  // Clear endcap bands
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(0, 0, 96, 46);
  ctx.fillRect(0, 722, 96, 46);

  // Crisp vertical spine typography
  ctx.save();
  ctx.translate(48, 384);
  ctx.rotate(Math.PI / 2);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(244,244,245,0.82)";
  ctx.font = "500 24px Inter, sans-serif";
  ctx.fillText(title, 0, 0, 480);

  ctx.fillStyle = "rgba(161,161,170,0.75)";
  ctx.font = "500 18px ui-monospace, monospace";
  ctx.fillText(String(year), 290, 0);
  ctx.fillText("AMAN HARWARA", -275, 0, 140);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeDiscTexture(title: string, year: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  const cx = 256;
  const cy = 256;

  // Metallic silver-aluminum base
  const base = ctx.createRadialGradient(cx, cy, 40, cx, cy, 256);
  base.addColorStop(0, "#101116");
  base.addColorStop(0.27, "#101116");
  base.addColorStop(0.28, "#b8c2d4");
  base.addColorStop(0.32, "#636b7e");
  base.addColorStop(0.34, "#4b5263");
  base.addColorStop(0.68, "#6a7388");
  base.addColorStop(0.95, "#555d70");
  base.addColorStop(1, "#d2dae8");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);

  // Fine concentric data tracks
  ctx.strokeStyle = "rgba(255,255,255,0.06)";
  ctx.lineWidth = 1;
  for (let r = 92; r < 242; r += 4) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Minimal silkscreened ring + typography
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "rgba(244,244,245,0.88)";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "600 18px Inter, sans-serif";
  ctx.fillText("AMAN HARWARA", cx, 118);

  ctx.font = "500 20px Inter, sans-serif";
  ctx.fillText(title, cx, 392, 260);

  ctx.fillStyle = "rgba(212,212,216,0.7)";
  ctx.font = "500 15px ui-monospace, monospace";
  ctx.fillText(String(year), 406, cy);
  ctx.fillText("CD-DA", 106, cy);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeBookletBackTexture(
  title: string,
  year: number,
  tracklist: { name: string; length: string }[] = []
): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, "#171820");
  grad.addColorStop(1, "#0f1016");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle right-edge hinge crease shadow
  const crease = ctx.createLinearGradient(440, 0, 512, 0);
  crease.addColorStop(0, "rgba(0,0,0,0)");
  crease.addColorStop(1, "rgba(0,0,0,0.45)");
  ctx.fillStyle = crease;
  ctx.fillRect(440, 0, 72, 512);

  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.font = "600 22px Inter, sans-serif";
  ctx.fillText(title, 40, 58, 420);

  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.beginPath();
  ctx.moveTo(40, 78);
  ctx.lineTo(466, 78);
  ctx.stroke();

  const maxLines = 10;
  const shown = tracklist.slice(0, maxLines);
  let y = 112;
  for (let i = 0; i < shown.length; i++) {
    const t = shown[i];
    ctx.fillStyle = "rgba(161,161,170,0.65)";
    ctx.font = "500 14px ui-monospace, monospace";
    ctx.textAlign = "left";
    ctx.fillText(String(i + 1).padStart(2, "0"), 40, y);

    ctx.fillStyle = "rgba(244,244,245,0.82)";
    ctx.font = "400 15px Inter, sans-serif";
    ctx.fillText(t.name, 74, y, 326);

    ctx.fillStyle = "rgba(161,161,170,0.65)";
    ctx.font = "400 14px ui-monospace, monospace";
    ctx.textAlign = "right";
    ctx.fillText(t.length, 466, y);
    y += 30;
  }

  if (tracklist.length > maxLines) {
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(161,161,170,0.55)";
    ctx.font = "400 13px ui-monospace, monospace";
    ctx.fillText(`+${tracklist.length - maxLines} more`, 40, y + 4);
  }

  ctx.textAlign = "left";
  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.beginPath();
  ctx.moveTo(40, 444);
  ctx.lineTo(466, 444);
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,0.34)";
  ctx.font = "500 13px ui-monospace, monospace";
  ctx.fillText(`© ${year} AMAN HARWARA`, 40, 474);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Dark-studio softbox environment so clear plastic catches crisp highlights without milky haze */
function createDarkStudioEnv(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x06070a);

  const box = (w: number, h: number, color: number, pos: [number, number, number], rotY = 0) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
    );
    m.position.set(...pos);
    m.rotation.y = rotY;
    envScene.add(m);
  };

  // Overhead angled key softbox + front fill card for CD sheen + cool right/left rims
  box(7, 2.2, 0xffffff, [-2.5, 4.2, 4.5], 0.35);
  box(5, 1.8, 0xe8eeff, [0.4, 1.8, 6.4], 0);
  box(1.6, 5.5, 0xcbd9ff, [5.8, 1.2, 2.5], -Math.PI / 2.4);
  box(1.4, 4.5, 0x90a4c8, [-5.6, 0.5, 2.2], Math.PI / 2.4);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      (obj.material as THREE.Material).dispose();
    }
  });
  return rt;
}

export function createStudioLights(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer
): CdSharedResources {
  const envRT = createDarkStudioEnv(renderer);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 1.05;

  // Neutral white key + balanced ambient so album artwork keeps true deep blacks & rich colors
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
  keyLight.position.set(-1.8, 2.4, 5.2);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xdbe8ff, 0.7);
  rimLight.position.set(3.8, 1.2, 2.4);
  scene.add(rimLight);

  const fillLight = new THREE.AmbientLight(0xffffff, 1.25);
  scene.add(fillLight);

  const ribsBump = makeRibsTexture();
  const shadowTex = makeShadowTexture();

  const trayMat = new THREE.MeshStandardMaterial({
    color: 0x0b0c10,
    roughness: 0.52,
    metalness: 0.08,
  });

  const acrylicRimMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e222d,
    transparent: true,
    opacity: 0.52,
    roughness: 0.06,
    metalness: 0.05,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    reflectivity: 1,
    envMapIntensity: 2.2,
    depthWrite: false,
  });

  // Black base + clearcoat adds zero milky diffuse haze over dark artwork, only crisp specular glare
  const acrylicFrontMat = new THREE.MeshPhysicalMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.16,
    roughness: 0.04,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    reflectivity: 1,
    envMapIntensity: 2.4,
    depthWrite: false,
  });

  const acrylicInnerMat = new THREE.MeshPhysicalMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.12,
    roughness: 0.06,
    clearcoat: 0.9,
    envMapIntensity: 1.8,
    depthWrite: false,
  });

  const spindleMat = new THREE.MeshStandardMaterial({
    color: 0x1c1e26,
    roughness: 0.35,
    metalness: 0.35,
  });

  return {
    envRT,
    loader: new THREE.TextureLoader(),
    maxAnisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
    ribsBump,
    shadowTex,
    trayMat,
    acrylicRimMat,
    acrylicFrontMat,
    acrylicInnerMat,
    spindleMat,
    dispose: () => {
      envRT.dispose();
      ribsBump.dispose();
      shadowTex.dispose();
      trayMat.dispose();
      acrylicRimMat.dispose();
      acrylicFrontMat.dispose();
      acrylicInnerMat.dispose();
      spindleMat.dispose();
    },
  };
}

export function createCdCaseObject(
  album: CdMeshInput,
  index: number,
  shared: CdSharedResources
): CdCaseObject {
  const year = new Date(album.date).getFullYear();
  const root = new THREE.Group();
  root.userData.cdIndex = index;

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTex: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T) => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T) => {
    ownedMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T) => {
    ownedTex.push(t);
    return t;
  };

  // --- Back tray & molded circular disc well ---
  const trayBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(LID_W, H, 0.052)),
    shared.trayMat
  );
  trayBox.position.set(0.08, 0, -0.024);
  root.add(trayBox);

  const wellPit = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.585, 64)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x0c0d12, roughness: 0.72 }))
  );
  wellPit.position.set(0.08, 0, 0.0025);
  root.add(wellPit);

  const wellRim = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.578, 0.612, 64)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x20222b, roughness: 0.45 }))
  );
  wellRim.position.set(0.08, 0, 0.003);
  root.add(wellRim);

  // Center molded rosette spindle
  const spindle = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.076, 0.084, 0.026, 20)),
    shared.spindleMat
  );
  spindle.rotation.x = Math.PI / 2;
  spindle.position.set(0.08, 0, 0.012);
  root.add(spindle);

  // --- Real 3D iridescent Compact Disc ---
  const discTex = trackTex(makeDiscTexture(album.title, year));
  const discMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: discTex,
      metalness: 0.72,
      roughness: 0.22,
      iridescence: 1.0,
      iridescenceIOR: 1.38,
      iridescenceThicknessRange: [160, 640],
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 2.8,
    })
  );
  const disc = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.085, 0.568, 72)),
    discMat
  );
  disc.position.set(0.08, 0, 0.008);
  root.add(disc);

  // --- Left molded translucent ribbed spine + real printed outer left spine edge ---
  const spineEdgeTex = trackTex(makeSpineEdgeTexture(album.title, year));
  const spineFrontMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b0c10,
      bumpMap: shared.ribsBump,
      bumpScale: 0.04,
      roughness: 0.22,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 2.0,
    })
  );
  const spineLeftEdgeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: spineEdgeTex,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.6,
    })
  );
  // BoxGeometry face order: +x, -x (outer left spine), +y, -y, +z (ribbed front), -z
  const spine = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(SPINE_W, H, D)),
    [
      shared.trayMat,
      spineLeftEdgeMat,
      shared.acrylicRimMat,
      shared.acrylicRimMat,
      spineFrontMat,
      shared.trayMat,
    ]
  );
  spine.position.set(HINGE_X - SPINE_W / 2, 0, 0);
  root.add(spine);

  // --- Real 3D hinged clear acrylic front lid ---
  const lidPivot = new THREE.Group();
  lidPivot.position.set(HINGE_X, 0, 0.044);
  root.add(lidPivot);

  const coverTex = trackTex(shared.loader.load(`/assets/music/${album.id}.webp`));
  coverTex.colorSpace = THREE.SRGBColorSpace;
  coverTex.anisotropy = shared.maxAnisotropy;

  const coverMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: coverTex,
      roughness: 0.82,
      metalness: 0,
      envMapIntensity: 0.08,
    })
  );
  const bookletFront = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.2, 1.2)),
    coverMat
  );
  bookletFront.position.set(LID_W / 2, 0, -0.004);
  lidPivot.add(bookletFront);

  const backTex = trackTex(makeBookletBackTexture(album.title, year, album.tracklist));
  const backMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: backTex,
      roughness: 0.65,
      metalness: 0.02,
      envMapIntensity: 0.4,
    })
  );
  const bookletBack = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.2, 1.2)),
    backMat
  );
  bookletBack.rotation.y = Math.PI;
  bookletBack.position.set(LID_W / 2, 0, -0.01);
  lidPivot.add(bookletBack);

  // Glossy clear polystyrene panes on front & inside of the lid
  const frontGlass = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.24, 1.22)),
    shared.acrylicFrontMat
  );
  frontGlass.position.set(LID_W / 2, 0, 0.008);
  lidPivot.add(frontGlass);

  const innerGlass = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.24, 1.22)),
    shared.acrylicInnerMat
  );
  innerGlass.rotation.y = Math.PI;
  innerGlass.position.set(LID_W / 2, 0, -0.014);
  lidPivot.add(innerGlass);

  // 4 real 3D clear acrylic perimeter rim walls on the lid
  const rimD = 0.036;
  const rimT = 0.024;
  const topRim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(LID_W, rimT, rimD)),
    shared.acrylicRimMat
  );
  topRim.position.set(LID_W / 2, H / 2 - rimT / 2, -0.008);
  lidPivot.add(topRim);

  const bottomRim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(LID_W, rimT, rimD)),
    shared.acrylicRimMat
  );
  bottomRim.position.set(LID_W / 2, -H / 2 + rimT / 2, -0.008);
  lidPivot.add(bottomRim);

  const rightRim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(rimT, H, rimD)),
    shared.acrylicRimMat
  );
  rightRim.position.set(LID_W - rimT / 2, 0, -0.008);
  lidPivot.add(rightRim);

  const hingeBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.02, H, rimD)),
    shared.acrylicRimMat
  );
  hingeBar.position.set(0.01, 0, -0.008);
  lidPivot.add(hingeBar);

  // 4 real 3D molded booklet retainer tabs
  const tabGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.026, 0.01));
  const tabCoords: [number, number][] = [
    [0.34, 0.59],
    [0.92, 0.59],
    [0.34, -0.59],
    [0.92, -0.59],
  ];
  for (const [tx, ty] of tabCoords) {
    const tab = new THREE.Mesh(tabGeo, shared.acrylicRimMat);
    tab.position.set(tx, ty, 0.005);
    lidPivot.add(tab);
  }

  // Soft studio ground shadow underneath the case
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shared.shadowTex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );
  const shadow = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.78, 0.86)),
    shadowMat
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, -0.68, 0);
  root.add(shadow);

  // Tag every child mesh with cdIndex for fast raycasting
  root.traverse((obj) => {
    obj.userData.cdIndex = index;
  });

  const dimColor = new THREE.Color();

  function setDim(dim: number) {
    const brightness = Math.max(0.1, 1 - dim * 0.88);
    dimColor.setScalar(brightness);
    coverMat.color.copy(dimColor);
    spineLeftEdgeMat.color.copy(dimColor);
    spineFrontMat.color.setRGB(
      0.043 * brightness,
      0.047 * brightness,
      0.063 * brightness
    );
    shadowMat.opacity = Math.max(0, 0.85 * (1 - dim));
  }

  return {
    id: album.id,
    index,
    root,
    lidPivot,
    disc,
    shadow,
    setDim,
    dispose: () => {
      ownedGeos.forEach((g) => g.dispose());
      ownedMats.forEach((m) => m.dispose());
      ownedTex.forEach((t) => t.dispose());
    },
  };
}
