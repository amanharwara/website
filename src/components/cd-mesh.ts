import {
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  ImageBitmapLoader,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PMREMGenerator,
  PlaneGeometry,
  RingGeometry,
  SRGBColorSpace,
  Scene,
  Texture,
  TextureLoader,
  TorusGeometry,
  WebGLRenderTarget,
  WebGLRenderer,
} from "three";

export interface CdMeshInput {
  id: string;
  title: string;
  date: string;
  coverUrl: string;
}

export interface CdSharedResources {
  envRT: WebGLRenderTarget;
  loader: TextureLoader;
  maxAnisotropy: number;
  ribsBump: CanvasTexture;
  readonly discGroovesBump: CanvasTexture;
  fadingMats: Material[];
  shadowTex: CanvasTexture;
  trayMat: MeshStandardMaterial;
  wellPitMat: MeshStandardMaterial;
  wellRimMat: MeshStandardMaterial;
  spindleMat: MeshStandardMaterial;
  bookletBackMat: MeshStandardMaterial;
  acrylicRimMat: MeshPhysicalMaterial;
  acrylicFrontMat: MeshPhysicalMaterial;
  discHubMat: MeshPhysicalMaterial;
  discClampMat: MeshStandardMaterial;
  discEdgeMat: MeshPhysicalMaterial;
  geos: {
    tray: BoxGeometry;
    wellPit: CircleGeometry;
    wellRim: RingGeometry;
    spindle: CylinderGeometry;
    spine: BoxGeometry;
    booklet: PlaneGeometry;
    frontGlass: PlaneGeometry;
    hRim: BoxGeometry;
    vRim: BoxGeometry;
    hingeBar: BoxGeometry;
    tab: BoxGeometry;
    shadow: PlaneGeometry;
    discShadow: PlaneGeometry;
    discFace: RingGeometry;
    discHub: RingGeometry;
    discClamp: RingGeometry;
    discEdge: TorusGeometry;
  };
  dispose: () => void;
}

export interface CdCaseObject {
  id: string;
  index: number;
  root: Group;
  caseGroup: Group;
  lidPivot: Group;
  discGroup: Group;
  discSpin: Group;
  readonly coverTexture: Texture | undefined;
  setDiscBlend: (other: Texture | undefined, amount: number) => void;
  setDim: (dim: number) => void;
  setCaseOpacity: (alpha: number) => void;
  setDiscShadowOpacity: (alpha: number) => void;
  isCoverLoaded: () => boolean;
  loadCover: () => Promise<void>;
  prepareSpine: () => void;
  ensureDisc: () => void;
  dispose: () => void;
}

const H = 1.25;
const D = 0.1;
const SPINE_W = 0.16;
const LID_W = 1.26;
const HINGE_X = -0.55; // left edge of lid / right edge of spine

function makeRibsTexture(): CanvasTexture {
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

  const tex = new CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function makeDiscGroovesBumpTexture(): CanvasTexture {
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

  const tex = new CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function makeShadowTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  // Stay strictly inside the square (r=59 < 64) with a smooth Gaussian falloff so
  // all four edges reach exact alpha=0 and never produce a hard cutoff.
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 59);
  grad.addColorStop(0, "rgba(0,0,0,0.58)");
  grad.addColorStop(0.32, "rgba(0,0,0,0.3)");
  grad.addColorStop(0.62, "rgba(0,0,0,0.09)");
  grad.addColorStop(0.84, "rgba(0,0,0,0.018)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

function makeSpineEdgeTexture(title: string, year: number): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.scale(1, 0.5);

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
  ctx.font = '500 16px "Inter Variable", Inter, sans-serif';
  ctx.fillText(title, 0, 0, 320);

  ctx.fillStyle = "rgba(161,161,170,0.75)";
  ctx.font = "500 12px ui-monospace, monospace";
  ctx.fillText(String(year), 192, 0);
  ctx.fillText("AMAN HARWARA", -182, 0, 96);
  ctx.restore();

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Dark-studio softbox environment so clear plastic & disc catch crisp highlights */
function createDarkStudioEnv(renderer: WebGLRenderer): WebGLRenderTarget {
  const envScene = new Scene();
  envScene.background = new Color(0x06070a);

  const box = (
    w: number,
    h: number,
    color: number,
    pos: [number, number, number],
    rotY = 0,
  ) => {
    const m = new Mesh(
      new PlaneGeometry(w, h),
      new MeshBasicMaterial({ color, side: DoubleSide }),
    );
    m.position.set(...pos);
    m.rotation.y = rotY;
    envScene.add(m);
  };

  box(7, 2.2, 0xffffff, [-2.5, 4.2, 4.5], 0.35);
  box(5, 1.8, 0xe8eeff, [0.4, 1.8, 6.4], 0);
  box(1.6, 5.5, 0xcbd9ff, [5.8, 1.2, 2.5], -Math.PI / 2.4);
  box(1.4, 4.5, 0x90a4c8, [-5.6, 0.5, 2.2], Math.PI / 2.4);

  const pmrem = new PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  envScene.traverse((obj) => {
    if (obj instanceof Mesh) {
      obj.geometry.dispose();
      (obj.material as Material).dispose();
    }
  });
  return rt;
}

export function createStudioLights(
  scene: Scene,
  renderer: WebGLRenderer,
): CdSharedResources {
  const envRT = createDarkStudioEnv(renderer);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 1.05;

  const keyLight = new DirectionalLight(0xffffff, 1.55);
  keyLight.position.set(-1.8, 2.4, 5.2);
  scene.add(keyLight);

  const rimLight = new DirectionalLight(0xdbe8ff, 0.7);
  rimLight.position.set(3.8, 1.2, 2.4);
  scene.add(rimLight);

  const fillLight = new AmbientLight(0xffffff, 1.25);
  scene.add(fillLight);

  const ribsBump = makeRibsTexture();
  let discGroovesBump: CanvasTexture | undefined;
  const shadowTex = makeShadowTexture();

  const trayMat = new MeshStandardMaterial({
    color: 0x0b0c10,
    roughness: 0.52,
    metalness: 0.08,
  });

  const wellPitMat = new MeshStandardMaterial({
    color: 0x090a0e,
    roughness: 0.72,
  });

  const wellRimMat = new MeshStandardMaterial({
    color: 0x20222b,
    roughness: 0.45,
  });

  const spindleMat = new MeshStandardMaterial({
    color: 0x1c1e26,
    roughness: 0.35,
    metalness: 0.35,
  });

  const bookletBackMat = new MeshStandardMaterial({
    color: 0x111219,
    roughness: 0.74,
    metalness: 0.02,
    envMapIntensity: 0.3,
  });

  const acrylicRimMat = new MeshPhysicalMaterial({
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
  const acrylicFrontMat = new MeshPhysicalMaterial({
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

  const discHubMat = new MeshPhysicalMaterial({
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

  const discClampMat = new MeshStandardMaterial({
    color: 0xdbe3f0,
    metalness: 0.85,
    roughness: 0.18,
    envMapIntensity: 2.4,
  });

  const discEdgeMat = new MeshPhysicalMaterial({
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
    tray: new BoxGeometry(LID_W, H, 0.052),
    wellPit: new CircleGeometry(0.585, 64),
    wellRim: new RingGeometry(0.578, 0.612, 64),
    spindle: new CylinderGeometry(0.076, 0.084, 0.026, 20),
    spine: new BoxGeometry(SPINE_W, H, D),
    booklet: new PlaneGeometry(1.2, 1.2),
    frontGlass: new PlaneGeometry(1.24, 1.22),
    hRim: new BoxGeometry(LID_W, rimT, rimD),
    vRim: new BoxGeometry(rimT, H, rimD),
    hingeBar: new BoxGeometry(0.02, H, rimD),
    tab: new BoxGeometry(0.11, 0.026, 0.01),
    shadow: new PlaneGeometry(1.86, 0.66),
    discShadow: new PlaneGeometry(1.42, 0.54),
    discFace: new RingGeometry(0.185, 0.575, 80),
    discHub: new RingGeometry(0.085, 0.188, 64),
    discClamp: new RingGeometry(0.182, 0.204, 64),
    discEdge: new TorusGeometry(0.575, 0.0055, 8, 80),
  };

  const fadingMats = [
    trayMat,
    wellPitMat,
    wellRimMat,
    spindleMat,
    bookletBackMat,
    acrylicRimMat,
    acrylicFrontMat,
  ].map((mat) => mat.clone());
  return {
    envRT,
    loader: new TextureLoader(),
    maxAnisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
    ribsBump,
    get discGroovesBump() {
      return (discGroovesBump ??= makeDiscGroovesBumpTexture());
    },
    fadingMats,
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
      discGroovesBump?.dispose();
      fadingMats.forEach((mat) => mat.dispose());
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
  onCoverLoad?: () => void,
): CdCaseObject {
  const year = new Date(album.date).getFullYear();
  const root = new Group();
  root.userData.cdIndex = index;

  const ownedMats: Material[] = [];
  const ownedTex: Texture[] = [];

  const trackMat = <T extends Material>(m: T) => {
    ownedMats.push(m);
    return m;
  };
  const trackTex = <T extends Texture>(t: T) => {
    ownedTex.push(t);
    return t;
  };

  // --- Jewel Case Group (opens hinged lid, then fades away after CD lifts out) ---
  const caseGroup = new Group();
  root.add(caseGroup);

  // Closed cases share materials; only the opening case uses the shared fade set.
  const caseTrayMat = shared.trayMat;
  const caseWellPitMat = shared.wellPitMat;
  const caseWellRimMat = shared.wellRimMat;
  const caseSpindleMat = shared.spindleMat;
  const caseBookletBackMat = shared.bookletBackMat;
  const caseRimMat = shared.acrylicRimMat;
  const caseFrontMat = shared.acrylicFrontMat;

  const trayBox = new Mesh(shared.geos.tray, caseTrayMat);
  trayBox.position.set(0.08, 0, -0.024);
  caseGroup.add(trayBox);

  const wellPit = new Mesh(shared.geos.wellPit, caseWellPitMat);
  wellPit.position.set(0.08, 0, 0.0025);
  caseGroup.add(wellPit);

  const wellRim = new Mesh(shared.geos.wellRim, caseWellRimMat);
  wellRim.position.set(0.08, 0, 0.003);
  caseGroup.add(wellRim);

  const spindle = new Mesh(shared.geos.spindle, caseSpindleMat);
  spindle.rotation.x = Math.PI / 2;
  spindle.position.set(0.08, 0, 0.012);
  caseGroup.add(spindle);

  let spinePrepared = false;
  function prepareSpine() {
    if (spinePrepared || disposed) return;
    spinePrepared = true;
    spineLeftEdgeMat.map = trackTex(makeSpineEdgeTexture(album.title, year));
    spineLeftEdgeMat.needsUpdate = true;
    onCoverLoad?.();
  }
  const spineFrontMat = trackMat(
    new MeshPhysicalMaterial({
      color: 0x0b0c10,
      bumpMap: shared.ribsBump,
      bumpScale: 0.04,
      roughness: 0.22,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 2.0,
    }),
  );
  const spineLeftEdgeMat = trackMat(
    new MeshPhysicalMaterial({
      color: 0x14151c,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.6,
    }),
  );
  const spine = new Mesh(shared.geos.spine, [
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
  const lidPivot = new Group();
  lidPivot.position.set(HINGE_X, 0, 0.044);
  caseGroup.add(lidPivot);

  let coverLoaded = false;
  let disposed = false;
  let coverTex: Texture | undefined;
  let loading: Promise<void> | undefined;
  let discMat: MeshPhysicalMaterial | undefined;
  const coverMat = trackMat(
    new MeshStandardMaterial({
      color: 0x14151c,
      roughness: 0.82,
      metalness: 0,
      envMapIntensity: 0.08,
    }),
  );
  function loadCover(): Promise<void> {
    if (disposed) return Promise.resolve();
    return (loading ??= new Promise<void>((resolve) => {
      const finish = (tex?: Texture) => {
        if (disposed) {
          tex?.dispose();
          (tex?.image as ImageBitmap | undefined)?.close?.();
          resolve();
          return;
        }
        if (tex) {
          coverTex = trackTex(tex);
          tex.colorSpace = SRGBColorSpace;
          tex.anisotropy = shared.maxAnisotropy;
          tex.needsUpdate = true;
          coverMat.map = tex;
          coverMat.needsUpdate = true;
          if (discMat) {
            discMat.map = tex;
            discMat.needsUpdate = true;
          }
        }
        coverLoaded = true;
        setDim(lastDim);
        onCoverLoad?.();
        resolve();
      };
      const fallback = () =>
        shared.loader.load(album.coverUrl, finish, undefined, () => finish());
      if (typeof createImageBitmap !== "function") {
        fallback();
        return;
      }
      new ImageBitmapLoader().setOptions({ imageOrientation: "flipY" }).load(
        album.coverUrl,
        (bitmap) => {
          const tex = new Texture(bitmap);
          // ImageBitmap pixels are already flipped by the decoder.
          tex.flipY = false;
          finish(tex);
        },
        undefined,
        fallback,
      );
    }));
  }
  const bookletFront = new Mesh(shared.geos.booklet, coverMat);
  bookletFront.position.set(LID_W / 2, 0, -0.004);
  lidPivot.add(bookletFront);

  // Clean dark minimal inside cover visible as the hinged lid swings open
  const bookletBack = new Mesh(shared.geos.booklet, caseBookletBackMat);
  bookletBack.rotation.y = Math.PI;
  bookletBack.position.set(LID_W / 2, 0, -0.009);
  lidPivot.add(bookletBack);

  const frontGlass = new Mesh(shared.geos.frontGlass, caseFrontMat);
  frontGlass.position.set(LID_W / 2, 0, 0.008);
  lidPivot.add(frontGlass);

  const rimT = 0.024;
  const topRim = new Mesh(shared.geos.hRim, caseRimMat);
  topRim.position.set(LID_W / 2, H / 2 - rimT / 2, -0.008);
  lidPivot.add(topRim);

  const bottomRim = new Mesh(shared.geos.hRim, caseRimMat);
  bottomRim.position.set(LID_W / 2, -H / 2 + rimT / 2, -0.008);
  lidPivot.add(bottomRim);

  const rightRim = new Mesh(shared.geos.vRim, caseRimMat);
  rightRim.position.set(LID_W - rimT / 2, 0, -0.008);
  lidPivot.add(rightRim);

  const hingeBar = new Mesh(shared.geos.hingeBar, caseRimMat);
  hingeBar.position.set(0.01, 0, -0.008);
  lidPivot.add(hingeBar);

  const tabCoords: [number, number][] = [
    [0.34, 0.59],
    [0.92, 0.59],
    [0.34, -0.59],
    [0.92, -0.59],
  ];
  for (const [tx, ty] of tabCoords) {
    const tab = new Mesh(shared.geos.tab, caseRimMat);
    tab.position.set(tx, ty, 0.005);
    lidPivot.add(tab);
  }

  const shadowMat = trackMat(
    new MeshBasicMaterial({
      map: shared.shadowTex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
  );
  const shadow = new Mesh(shared.geos.shadow, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, -0.665, 0);
  caseGroup.add(shadow);

  // --- Standalone 3D Picture-Disc CD (album cover art printed onto glossy iridescent disc) ---
  const discGroup = new Group();
  discGroup.visible = false;
  root.add(discGroup);

  const discSpin = new Group();
  discGroup.add(discSpin);

  let discBuilt = false;
  let discShadowMat: MeshBasicMaterial | undefined;
  const otherCover = { value: null as Texture | null };
  const coverMix = { value: 0 };
  function ensureDisc() {
    if (discBuilt) return;
    discBuilt = true;
    discMat = trackMat(
      new MeshPhysicalMaterial({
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
      }),
    );

    // Blend the printed artwork before lighting, leaving the physical finish intact.
    discMat.onBeforeCompile = (shader) => {
      shader.uniforms.otherCover = otherCover;
      shader.uniforms.coverMix = coverMix;
      shader.fragmentShader = `
        uniform sampler2D otherCover;
        uniform float coverMix;
        ${shader.fragmentShader}
      `.replace("#include <map_fragment>", `
        #ifdef USE_MAP
          vec4 artwork = texture2D(map, vMapUv);
          if (coverMix > 0.0) {
            artwork = mix(artwork, texture2D(otherCover, vMapUv), coverMix);
          }
          diffuseColor *= artwork;
        #endif
      `);
    };

    const discFace = new Mesh(shared.geos.discFace, discMat);
    discSpin.add(discFace);

    const discHub = new Mesh(shared.geos.discHub, shared.discHubMat);
    discSpin.add(discHub);

    const discClamp = new Mesh(shared.geos.discClamp, shared.discClampMat);
    discClamp.position.z = 0.001;
    discSpin.add(discClamp);

    const discEdge = new Mesh(shared.geos.discEdge, shared.discEdgeMat);
    discSpin.add(discEdge);

    // Invisible center-hole hit target so clicking dead center on the CD still closes it
    const discHoleHit = new Mesh(
      shared.geos.wellPit,
      trackMat(
        new MeshBasicMaterial({
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      ),
    );
    discHoleHit.scale.setScalar(0.16);
    discGroup.add(discHoleHit);

    discShadowMat = trackMat(
      new MeshBasicMaterial({
        map: shared.shadowTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const discShadow = new Mesh(shared.geos.discShadow, discShadowMat);
    discShadow.rotation.x = -Math.PI / 2;
    discShadow.position.set(0, -0.65, 0);
    discGroup.add(discShadow);

    discGroup.traverse((obj) => {
      obj.userData.cdIndex = index;
    });
  }

  // Tag every child mesh with cdIndex for fast raycasting (both case and standalone disc)
  root.traverse((obj) => {
    obj.userData.cdIndex = index;
  });

  const dimColor = new Color();
  let lastDim = 0;
  let lastCaseAlpha = 1;

  const opaqueCaseMats = [coverMat, spineFrontMat, spineLeftEdgeMat];

  function applyShadow() {
    shadowMat.opacity = Math.max(0, 0.85 * (1 - lastDim) * lastCaseAlpha);
  }

  function setDim(dim: number) {
    lastDim = dim;
    const brightness = Math.max(0.1, 1 - dim * 0.88);
    dimColor.setScalar(brightness);
    if (coverTex) coverMat.color.copy(dimColor);
    else coverMat.color.setHex(0x14151c);
    spineLeftEdgeMat.color.copy(dimColor);
    spineFrontMat.color.setRGB(
      0.043 * brightness,
      0.047 * brightness,
      0.063 * brightness,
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
    const baseMats = [
      caseTrayMat,
      caseWellPitMat,
      caseWellRimMat,
      caseSpindleMat,
      caseBookletBackMat,
      caseRimMat,
      caseFrontMat,
    ];
    const fadeMats = shared.fadingMats;
    caseGroup.traverse((obj) => {
      if (!(obj instanceof Mesh)) return;
      const swap = (mat: Material) => {
        const idx = baseMats.indexOf(mat as typeof caseTrayMat);
        const fadeIdx = fadeMats.indexOf(mat);
        const i = idx >= 0 ? idx : fadeIdx;
        return i < 0 ? mat : fading ? fadeMats[i] : baseMats[i];
      };
      obj.material = Array.isArray(obj.material)
        ? obj.material.map(swap)
        : swap(obj.material);
    });
    if (fading)
      fadeMats.forEach((mat, i) => {
        if (!mat.transparent) {
          mat.transparent = true;
          mat.needsUpdate = true;
        }
        mat.depthWrite = false;
        mat.opacity = baseMats[i].opacity * clamped;
      });
    applyShadow();
  }

  function setDiscShadowOpacity(alpha: number) {
    if (discShadowMat) discShadowMat.opacity = Math.max(0, 0.78 * alpha);
  }

  return {
    id: album.id,
    index,
    root,
    caseGroup,
    lidPivot,
    discGroup,
    discSpin,
    get coverTexture() { return coverTex; },
    setDiscBlend(other, amount) {
      otherCover.value = other ?? null;
      coverMix.value = other ? amount : 0;
    },
    setDim,
    setCaseOpacity,
    setDiscShadowOpacity,
    isCoverLoaded: () => coverLoaded,
    loadCover,
    prepareSpine,
    ensureDisc,
    dispose: () => {
      disposed = true;
      ownedTex.forEach((t) => (t.image as ImageBitmap | undefined)?.close?.());
      ownedMats.forEach((m) => m.dispose());
      ownedTex.forEach((t) => t.dispose());
    },
  };
}
