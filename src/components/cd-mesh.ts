import * as THREE from "three";

export interface CdMeshInput {
  id: string;
  title: string;
  date: string;
}

export interface CdSharedResources {
  envRT: THREE.WebGLRenderTarget;
  loader: THREE.TextureLoader;
  maxAnisotropy: number;
  ribsBump: THREE.CanvasTexture;
  discGroovesBump: THREE.CanvasTexture;
  shadowTex: THREE.CanvasTexture;
  trayMat: THREE.MeshStandardMaterial;
  wellPitMat: THREE.MeshStandardMaterial;
  wellRimMat: THREE.MeshStandardMaterial;
  spindleMat: THREE.MeshStandardMaterial;
  bookletBackMat: THREE.MeshStandardMaterial;
  acrylicRimMat: THREE.MeshPhysicalMaterial;
  acrylicFrontMat: THREE.MeshPhysicalMaterial;
  discHubMat: THREE.MeshPhysicalMaterial;
  discClampMat: THREE.MeshStandardMaterial;
  discEdgeMat: THREE.MeshPhysicalMaterial;
  geos: {
    tray: THREE.BoxGeometry;
    wellPit: THREE.CircleGeometry;
    wellRim: THREE.RingGeometry;
    spindle: THREE.CylinderGeometry;
    spine: THREE.BoxGeometry;
    booklet: THREE.PlaneGeometry;
    frontGlass: THREE.PlaneGeometry;
    hRim: THREE.BoxGeometry;
    vRim: THREE.BoxGeometry;
    hingeBar: THREE.BoxGeometry;
    tab: THREE.BoxGeometry;
    shadow: THREE.PlaneGeometry;
    discShadow: THREE.PlaneGeometry;
    discFace: THREE.RingGeometry;
    discHub: THREE.RingGeometry;
    discClamp: THREE.RingGeometry;
    discEdge: THREE.TorusGeometry;
  };
  dispose: () => void;
}

export interface CdCaseObject {
  id: string;
  index: number;
  root: THREE.Group;
  caseGroup: THREE.Group;
  lidPivot: THREE.Group;
  discGroup: THREE.Group;
  discSpin: THREE.Group;
  setDim: (dim: number) => void;
  setCaseOpacity: (alpha: number) => void;
  setDiscShadowOpacity: (alpha: number) => void;
  isCoverLoaded: () => boolean;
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

function makeDiscGroovesBumpTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  const cx = 128;
  const cy = 128;

  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 256, 256);

  // Fine concentric micro-grooves so light catches across the printed cover art
  for (let r = 44; r < 126; r += 2) {
    ctx.strokeStyle = r % 4 === 0 ? "#a4a4a4" : "#646464";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle outer bevel lip & silkscreen ring
  ctx.strokeStyle = "#d0d0d0";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 123, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function makeShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  // Stay strictly inside the square (r=118 < 128) with a smooth Gaussian falloff so
  // all four edges reach exact alpha=0 and never produce a hard cutoff.
  const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 118);
  grad.addColorStop(0, "rgba(0,0,0,0.58)");
  grad.addColorStop(0.32, "rgba(0,0,0,0.3)");
  grad.addColorStop(0.62, "rgba(0,0,0,0.09)");
  grad.addColorStop(0.84, "rgba(0,0,0,0.018)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

function makeSpineEdgeTexture(title: string, year: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 512;
  const ctx = c.getContext("2d")!;

  ctx.fillStyle = "#15161d";
  ctx.fillRect(0, 0, 64, 512);

  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(0, 0, 64, 30);
  ctx.fillRect(0, 482, 64, 30);

  ctx.save();
  ctx.translate(32, 256);
  ctx.rotate(Math.PI / 2);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(244,244,245,0.82)";
  ctx.font = "500 16px Inter, sans-serif";
  ctx.fillText(title, 0, 0, 320);

  ctx.fillStyle = "rgba(161,161,170,0.75)";
  ctx.font = "500 12px ui-monospace, monospace";
  ctx.fillText(String(year), 192, 0);
  ctx.fillText("AMAN HARWARA", -182, 0, 96);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Dark-studio softbox environment so clear plastic & disc catch crisp highlights */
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

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
  keyLight.position.set(-1.8, 2.4, 5.2);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xdbe8ff, 0.7);
  rimLight.position.set(3.8, 1.2, 2.4);
  scene.add(rimLight);

  const fillLight = new THREE.AmbientLight(0xffffff, 1.25);
  scene.add(fillLight);

  const ribsBump = makeRibsTexture();
  const discGroovesBump = makeDiscGroovesBumpTexture();
  const shadowTex = makeShadowTexture();

  const trayMat = new THREE.MeshStandardMaterial({
    color: 0x0b0c10,
    roughness: 0.52,
    metalness: 0.08,
  });

  const wellPitMat = new THREE.MeshStandardMaterial({
    color: 0x090a0e,
    roughness: 0.72,
  });

  const wellRimMat = new THREE.MeshStandardMaterial({
    color: 0x20222b,
    roughness: 0.45,
  });

  const spindleMat = new THREE.MeshStandardMaterial({
    color: 0x1c1e26,
    roughness: 0.35,
    metalness: 0.35,
  });

  const bookletBackMat = new THREE.MeshStandardMaterial({
    color: 0x111219,
    roughness: 0.74,
    metalness: 0.02,
    envMapIntensity: 0.3,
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

  const discHubMat = new THREE.MeshPhysicalMaterial({
    color: 0xcbd5e1,
    transparent: true,
    opacity: 0.24,
    roughness: 0.08,
    metalness: 0.1,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    envMapIntensity: 2.2,
    depthWrite: false,
  });

  const discClampMat = new THREE.MeshStandardMaterial({
    color: 0xdbe3f0,
    metalness: 0.85,
    roughness: 0.18,
    envMapIntensity: 2.4,
  });

  const discEdgeMat = new THREE.MeshPhysicalMaterial({
    color: 0x94a3b8,
    transparent: true,
    opacity: 0.65,
    roughness: 0.08,
    metalness: 0.25,
    clearcoat: 1,
    envMapIntensity: 2.2,
  });

  const rimD = 0.036;
  const rimT = 0.024;
  const geos = {
    tray: new THREE.BoxGeometry(LID_W, H, 0.052),
    wellPit: new THREE.CircleGeometry(0.585, 64),
    wellRim: new THREE.RingGeometry(0.578, 0.612, 64),
    spindle: new THREE.CylinderGeometry(0.076, 0.084, 0.026, 20),
    spine: new THREE.BoxGeometry(SPINE_W, H, D),
    booklet: new THREE.PlaneGeometry(1.2, 1.2),
    frontGlass: new THREE.PlaneGeometry(1.24, 1.22),
    hRim: new THREE.BoxGeometry(LID_W, rimT, rimD),
    vRim: new THREE.BoxGeometry(rimT, H, rimD),
    hingeBar: new THREE.BoxGeometry(0.02, H, rimD),
    tab: new THREE.BoxGeometry(0.11, 0.026, 0.01),
    shadow: new THREE.PlaneGeometry(1.86, 0.66),
    discShadow: new THREE.PlaneGeometry(1.42, 0.54),
    discFace: new THREE.RingGeometry(0.185, 0.575, 80),
    discHub: new THREE.RingGeometry(0.085, 0.188, 64),
    discClamp: new THREE.RingGeometry(0.182, 0.204, 64),
    discEdge: new THREE.TorusGeometry(0.575, 0.0055, 8, 80),
  };

  return {
    envRT,
    loader: new THREE.TextureLoader(),
    maxAnisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
    ribsBump,
    discGroovesBump,
    shadowTex,
    trayMat,
    wellPitMat,
    wellRimMat,
    spindleMat,
    bookletBackMat,
    acrylicRimMat,
    acrylicFrontMat,
    discHubMat,
    discClampMat,
    discEdgeMat,
    geos,
    dispose: () => {
      envRT.dispose();
      ribsBump.dispose();
      discGroovesBump.dispose();
      shadowTex.dispose();
      trayMat.dispose();
      wellPitMat.dispose();
      wellRimMat.dispose();
      spindleMat.dispose();
      bookletBackMat.dispose();
      acrylicRimMat.dispose();
      acrylicFrontMat.dispose();
      discHubMat.dispose();
      discClampMat.dispose();
      discEdgeMat.dispose();
      Object.values(geos).forEach((g) => g.dispose());
    },
  };
}

export function createCdCaseObject(
  album: CdMeshInput,
  index: number,
  shared: CdSharedResources,
  onCoverLoad?: () => void
): CdCaseObject {
  const year = new Date(album.date).getFullYear();
  const root = new THREE.Group();
  root.userData.cdIndex = index;

  const ownedMats: THREE.Material[] = [];
  const ownedTex: THREE.Texture[] = [];

  const trackMat = <T extends THREE.Material>(m: T) => {
    ownedMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T) => {
    ownedTex.push(t);
    return t;
  };

  // --- Jewel Case Group (opens hinged lid, then fades away after CD lifts out) ---
  const caseGroup = new THREE.Group();
  root.add(caseGroup);

  // Cloned per-case materials share compiled WebGL programs while supporting independent fade-out
  const caseTrayMat = trackMat(shared.trayMat.clone());
  const caseWellPitMat = trackMat(shared.wellPitMat.clone());
  const caseWellRimMat = trackMat(shared.wellRimMat.clone());
  const caseSpindleMat = trackMat(shared.spindleMat.clone());
  const caseBookletBackMat = trackMat(shared.bookletBackMat.clone());
  const caseRimMat = trackMat(shared.acrylicRimMat.clone());
  const caseFrontMat = trackMat(shared.acrylicFrontMat.clone());

  const trayBox = new THREE.Mesh(shared.geos.tray, caseTrayMat);
  trayBox.position.set(0.08, 0, -0.024);
  caseGroup.add(trayBox);

  const wellPit = new THREE.Mesh(shared.geos.wellPit, caseWellPitMat);
  wellPit.position.set(0.08, 0, 0.0025);
  caseGroup.add(wellPit);

  const wellRim = new THREE.Mesh(shared.geos.wellRim, caseWellRimMat);
  wellRim.position.set(0.08, 0, 0.003);
  caseGroup.add(wellRim);

  const spindle = new THREE.Mesh(shared.geos.spindle, caseSpindleMat);
  spindle.rotation.x = Math.PI / 2;
  spindle.position.set(0.08, 0, 0.012);
  caseGroup.add(spindle);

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
  const spine = new THREE.Mesh(shared.geos.spine, [
    caseTrayMat,
    spineLeftEdgeMat,
    caseRimMat,
    caseRimMat,
    spineFrontMat,
    caseTrayMat,
  ]);
  spine.position.set(HINGE_X - SPINE_W / 2, 0, 0);
  caseGroup.add(spine);

  // Hinged clear acrylic front lid
  const lidPivot = new THREE.Group();
  lidPivot.position.set(HINGE_X, 0, 0.044);
  caseGroup.add(lidPivot);

  let coverLoaded = false;
  const coverTex = trackTex(
    shared.loader.load(
      `/assets/music/${album.id}.webp`,
      () => {
        coverLoaded = true;
        onCoverLoad?.();
      },
      undefined,
      () => {
        coverLoaded = true;
        onCoverLoad?.();
      }
    )
  );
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
  const bookletFront = new THREE.Mesh(shared.geos.booklet, coverMat);
  bookletFront.position.set(LID_W / 2, 0, -0.004);
  lidPivot.add(bookletFront);

  // Clean dark minimal inside cover visible as the hinged lid swings open
  const bookletBack = new THREE.Mesh(shared.geos.booklet, caseBookletBackMat);
  bookletBack.rotation.y = Math.PI;
  bookletBack.position.set(LID_W / 2, 0, -0.009);
  lidPivot.add(bookletBack);

  const frontGlass = new THREE.Mesh(shared.geos.frontGlass, caseFrontMat);
  frontGlass.position.set(LID_W / 2, 0, 0.008);
  lidPivot.add(frontGlass);

  const rimT = 0.024;
  const topRim = new THREE.Mesh(shared.geos.hRim, caseRimMat);
  topRim.position.set(LID_W / 2, H / 2 - rimT / 2, -0.008);
  lidPivot.add(topRim);

  const bottomRim = new THREE.Mesh(shared.geos.hRim, caseRimMat);
  bottomRim.position.set(LID_W / 2, -H / 2 + rimT / 2, -0.008);
  lidPivot.add(bottomRim);

  const rightRim = new THREE.Mesh(shared.geos.vRim, caseRimMat);
  rightRim.position.set(LID_W - rimT / 2, 0, -0.008);
  lidPivot.add(rightRim);

  const hingeBar = new THREE.Mesh(shared.geos.hingeBar, caseRimMat);
  hingeBar.position.set(0.01, 0, -0.008);
  lidPivot.add(hingeBar);

  const tabCoords: [number, number][] = [
    [0.34, 0.59],
    [0.92, 0.59],
    [0.34, -0.59],
    [0.92, -0.59],
  ];
  for (const [tx, ty] of tabCoords) {
    const tab = new THREE.Mesh(shared.geos.tab, caseRimMat);
    tab.position.set(tx, ty, 0.005);
    lidPivot.add(tab);
  }

  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shared.shadowTex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );
  const shadow = new THREE.Mesh(shared.geos.shadow, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, -0.665, 0);
  caseGroup.add(shadow);

  // --- Standalone 3D Picture-Disc CD (album cover art printed onto glossy iridescent disc) ---
  const discGroup = new THREE.Group();
  discGroup.visible = false;
  root.add(discGroup);

  const discSpin = new THREE.Group();
  discGroup.add(discSpin);

  const discMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: coverTex,
      bumpMap: shared.discGroovesBump,
      bumpScale: 0.007,
      metalness: 0.16,
      roughness: 0.25,
      iridescence: 0.9,
      iridescenceIOR: 1.35,
      iridescenceThicknessMinimum: 160,
      iridescenceThicknessMaximum: 640,
      clearcoat: 1.0,
      clearcoatRoughness: 0.055,
      envMapIntensity: 1.45,
    })
  );

  const discFace = new THREE.Mesh(shared.geos.discFace, discMat);
  discSpin.add(discFace);

  const discHub = new THREE.Mesh(shared.geos.discHub, shared.discHubMat);
  discSpin.add(discHub);

  const discClamp = new THREE.Mesh(shared.geos.discClamp, shared.discClampMat);
  discClamp.position.z = 0.001;
  discSpin.add(discClamp);

  const discEdge = new THREE.Mesh(shared.geos.discEdge, shared.discEdgeMat);
  discSpin.add(discEdge);

  // Invisible center-hole hit target so clicking dead center on the CD still closes it
  const discHoleHit = new THREE.Mesh(
    shared.geos.wellPit,
    trackMat(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }))
  );
  discHoleHit.scale.setScalar(0.16);
  discGroup.add(discHoleHit);

  const discShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shared.shadowTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
  );
  const discShadow = new THREE.Mesh(shared.geos.discShadow, discShadowMat);
  discShadow.rotation.x = -Math.PI / 2;
  discShadow.position.set(0, -0.65, 0);
  discGroup.add(discShadow);

  // Tag every child mesh with cdIndex for fast raycasting (both case and standalone disc)
  root.traverse((obj) => {
    obj.userData.cdIndex = index;
  });

  const dimColor = new THREE.Color();
  let lastDim = 0;
  let lastCaseAlpha = 1;

  const opaqueCaseMats = [
    caseTrayMat,
    caseWellPitMat,
    caseWellRimMat,
    caseSpindleMat,
    caseBookletBackMat,
    coverMat,
    spineFrontMat,
    spineLeftEdgeMat,
  ];

  function applyShadow() {
    shadowMat.opacity = Math.max(0, 0.85 * (1 - lastDim) * lastCaseAlpha);
  }

  function setDim(dim: number) {
    lastDim = dim;
    const brightness = Math.max(0.1, 1 - dim * 0.88);
    dimColor.setScalar(brightness);
    coverMat.color.copy(dimColor);
    spineLeftEdgeMat.color.copy(dimColor);
    spineFrontMat.color.setRGB(
      0.043 * brightness,
      0.047 * brightness,
      0.063 * brightness
    );
    applyShadow();
  }

  function setCaseOpacity(alpha: number) {
    const clamped = alpha <= 0.01 ? 0 : alpha >= 0.99 ? 1 : alpha;
    if (clamped === lastCaseAlpha) return;
    lastCaseAlpha = clamped;

    caseGroup.visible = clamped > 0;
    if (clamped === 0) return;

    const fading = clamped < 1;
    for (const mat of opaqueCaseMats) {
      if (mat.transparent !== fading) {
        mat.transparent = fading;
        mat.needsUpdate = true;
      }
      mat.depthWrite = !fading;
      mat.opacity = clamped;
    }
    caseRimMat.opacity = 0.52 * clamped;
    caseFrontMat.opacity = 0.16 * clamped;
    applyShadow();
  }

  function setDiscShadowOpacity(alpha: number) {
    discShadowMat.opacity = Math.max(0, 0.78 * alpha);
  }

  return {
    id: album.id,
    index,
    root,
    caseGroup,
    lidPivot,
    discGroup,
    discSpin,
    setDim,
    setCaseOpacity,
    setDiscShadowOpacity,
    isCoverLoaded: () => coverLoaded,
    dispose: () => {
      ownedMats.forEach((m) => m.dispose());
      ownedTex.forEach((t) => t.dispose());
    },
  };
}
