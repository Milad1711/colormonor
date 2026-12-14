/**
 * three-kit — small helpers shared by the WebGL scenes (manor, tube board).
 * Keeps the cartoon look consistent: banded toon shading, soft warm lights,
 * and disciplined disposal so screens can mount/unmount freely.
 */

import * as THREE from "three";

/** 4-step luminance ramp for MeshToonMaterial banding. */
export function makeToonGradient(): THREE.DataTexture {
  const data = new Uint8Array([96, 150, 210, 255]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function toonMat(color: THREE.ColorRepresentation, gradient: THREE.DataTexture, extra?: Partial<THREE.MeshToonMaterialParameters>): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color, gradientMap: gradient, ...extra });
}

/** Recursively dispose geometries + materials (+ their textures). */
export function disposeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = (mesh as unknown as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => disposeMaterial(m));
    } else if (mat) {
      disposeMaterial(mat);
    }
  });
}

function disposeMaterial(m: THREE.Material): void {
  const rec = m as unknown as Record<string, unknown>;
  for (const key of ["map", "gradientMap", "alphaMap", "envMap"]) {
    const tex = rec[key] as THREE.Texture | undefined;
    if (tex && typeof tex.dispose === "function") tex.dispose();
  }
  m.dispose();
}

export interface FitOptions {
  /** extra world units above the box top that must stay visible (pour flights) */
  headroom?: number;
  margin?: number;
  /** vertical offset of the look-at point relative to the box center */
  lookBias?: number;
}

export interface FitResult {
  /** the point the camera should keep looking at (for per-frame lookAt) */
  lookAt: THREE.Vector3;
}

/**
 * Position the camera so a box of the given size fits both axes.
 * The camera looks slightly downward (fixed angle) to keep the board readable.
 */
export function fitBoardCamera(
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
  depth: number,
  center: THREE.Vector3,
  opts: FitOptions = {},
): FitResult {
  const { headroom = 1.2, margin = 1.1, lookBias = -0.28 } = opts;
  const vFov = (camera.fov * Math.PI) / 180;
  const aspect = Math.max(camera.aspect, 0.35);
  const effH = height + headroom;
  const distV = (effH * margin) / (2 * Math.tan(vFov / 2));
  const distH2 = (width * margin) / (2 * Math.tan(vFov / 2) * aspect);
  const dist = Math.max(distV, distH2) + depth * 0.22;
  camera.position.set(center.x, center.y + effH * 0.42 + 1.1, center.z + dist);
  const look = new THREE.Vector3(center.x, center.y + effH * lookBias, center.z);
  camera.lookAt(look);
  return { lookAt: look };
}

/** Create the renderer with mobile-friendly defaults. Throws if WebGL is unavailable. */
export function createRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x000000, 0);
  const dpr = typeof window === "undefined" ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}

export function hasWebGL(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (canvas.getContext("webgl2") || canvas.getContext("webgl")));
  } catch {
    return false;
  }
}

/* ======================= procedural canvas textures ======================= */
/* Small white-based pattern textures (128–256 px canvases). Materials tint
 * them via their `color`, so one pattern serves every room/furniture hue.
 * The source canvas is cached module-level; every call returns a fresh
 * CanvasTexture so scene teardown can dispose textures safely. */

function canvasOf(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  draw(ctx, size);
  return c;
}

function texFrom(canvas: HTMLCanvasElement, repeatX: number, repeatY: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

/** Wood plank/parquet grain — near-white base with warm grain streaks and
 * plank joints; tinted by the floor/furniture color. */
let _woodCanvas: HTMLCanvasElement | null = null;
export function woodTex(repeatX = 3, repeatY = 2): THREE.CanvasTexture {
  if (!_woodCanvas) {
    _woodCanvas = canvasOf(256, (ctx, s) => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, s, s);
    // two planks stacked vertically with a joint
    ctx.fillStyle = "rgba(120,72,30,0.16)";
    ctx.fillRect(0, s / 2 - 2, s, 4);
    // subtle grain waves
    for (let i = 0; i < 26; i++) {
      const y = (i / 26) * s + Math.sin(i * 3.1) * 3;
      ctx.strokeStyle = `rgba(110,68,28,${0.05 + (i % 3) * 0.028})`;
      ctx.lineWidth = 1 + (i % 4 === 0 ? 1.4 : 0);
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= s; x += 16) {
        ctx.lineTo(x, y + Math.sin(x * 0.045 + i) * 2.4);
      }
      ctx.stroke();
    }
    // scattered knots
    ctx.strokeStyle = "rgba(96,56,22,0.14)";
    for (const [kx, ky, kr] of [[64, 64, 5], [190, 170, 4]] as const) {
      ctx.beginPath();
      ctx.ellipse(kx, ky, kr * 2.2, kr, 0.4, 0, Math.PI * 2);
      ctx.stroke();
    }
    });
  }
  return texFrom(_woodCanvas, repeatX, repeatY);
}

/** Fabric weave — fine cross-hatch + soft tuft shading; tinted by fabric color. */
let _fabricCanvas: HTMLCanvasElement | null = null;
export function fabricTex(repeatX = 4, repeatY = 4): THREE.CanvasTexture {
  if (!_fabricCanvas) {
    _fabricCanvas = canvasOf(128, (ctx, s) => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = "rgba(90,70,60,0.10)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= s; i += 6) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, s);
      ctx.moveTo(0, i);
      ctx.lineTo(s, i);
      ctx.stroke();
    }
    // soft tuft dimples
    for (const [tx, ty] of [[34, 34], [96, 62], [58, 98]] as const) {
      const g = ctx.createRadialGradient(tx, ty, 1, tx, ty, 16);
      g.addColorStop(0, "rgba(70,50,44,0.16)");
      g.addColorStop(1, "rgba(70,50,44,0)");
      ctx.fillStyle = g;
      ctx.fillRect(tx - 16, ty - 16, 32, 32);
    }
    });
  }
  return texFrom(_fabricCanvas, repeatX, repeatY);
}

/** Wallpaper — faded vertical stripes with a whisper of damask dots;
 * tinted by the wall color. */
let _wallCanvas: HTMLCanvasElement | null = null;
export function wallpaperTex(repeatX = 6, repeatY = 1.6): THREE.CanvasTexture {
  if (!_wallCanvas) {
    _wallCanvas = canvasOf(128, (ctx, s) => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, s, s);
    // faded stripes
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = "rgba(150,120,80,0.075)";
      ctx.fillRect(i * 32, 0, 14, s);
      ctx.fillStyle = "rgba(150,120,80,0.035)";
      ctx.fillRect(i * 32 + 20, 0, 6, s);
    }
    // tiny damask dots between stripes
    ctx.fillStyle = "rgba(150,120,80,0.08)";
    for (let y = 10; y < s; y += 26) {
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(i * 32 + 26, y + (i % 2 ? 12 : 0), 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    });
  }
  return texFrom(_wallCanvas, repeatX, repeatY);
}

/** Soft radial gradient — glow halos, floor light pools, glow discs and
 * soft blob shadows. Colors blend white center → transparent edge. */
let _glowCanvas: HTMLCanvasElement | null = null;
export function glowTex(): THREE.CanvasTexture {
  if (!_glowCanvas) {
    _glowCanvas = canvasOf(128, (ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.35, "rgba(255,255,255,0.55)");
      g.addColorStop(0.7, "rgba(255,255,255,0.16)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    });
  }
  const tex = new THREE.CanvasTexture(_glowCanvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Standard warm cartoon light rig: hemisphere + key directional with shadows. */
export function createLightRig(shadowBounds = 9): { hemi: THREE.HemisphereLight; key: THREE.DirectionalLight; fill: THREE.DirectionalLight } {
  const hemi = new THREE.HemisphereLight(0xfff2d8, 0x9cc97f, 1.05);
  const key = new THREE.DirectionalLight(0xffe3b0, 2.1);
  key.position.set(-7, 11, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -shadowBounds;
  key.shadow.camera.right = shadowBounds;
  key.shadow.camera.top = shadowBounds;
  key.shadow.camera.bottom = -shadowBounds;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 40;
  key.shadow.bias = -0.0005;
  const fill = new THREE.DirectionalLight(0xffd9ec, 0.55);
  fill.position.set(8, 5, -7);
  return { hemi, key, fill };
}
