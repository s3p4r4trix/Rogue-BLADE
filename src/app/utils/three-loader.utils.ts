import type * as THREE from 'three';

/**
 * Type alias for the lazily imported Three.js namespace.
 */
export type ThreeModule = typeof import('three');

/**
 * userData key marking a texture shared across rigs (for example the studio reflection map).
 * disposeObject3D skips flagged textures so one rig's disposal cannot free them for the rest.
 */
export const SHARED_RESOURCE_FLAG = 'isSharedResource';

let cachedThreePromise: Promise<ThreeModule> | null = null;

/**
 * Dynamically loads Three.js once and caches the resolved module promise.
 * Keeps Three.js in a separate async chunk so the initial application bundle adds zero bytes.
 */
export function loadThreeModule(): Promise<ThreeModule> {
  if (!cachedThreePromise) {
    cachedThreePromise = import('three');
  }
  return cachedThreePromise;
}

/**
 * Checks whether the current browser canvas can obtain a WebGL context without throwing.
 * Returns false in jsdom/Vitest or environments with disabled GPU acceleration.
 */
export function isWebGLAvailable(canvas?: HTMLCanvasElement | null): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const targetCanvas = canvas ?? document.createElement('canvas');
    if (typeof targetCanvas.getContext !== 'function') {
      return false;
    }
    const gl =
      targetCanvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ||
      targetCanvas.getContext('webgl', { failIfMajorPerformanceCaveat: false });
    return gl !== null;
  } catch {
    return false;
  }
}

/**
 * Recursively disposes every Geometry, Material, and Texture attached to a Three.js subtree.
 * Prevents GPU memory leaks across route switches, battle restarts, and Workshop part swaps.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      mesh.geometry.dispose();
    }

    const materialProp = (mesh as { material?: THREE.Material | THREE.Material[] }).material;
    if (!materialProp) return;

    const materials = Array.isArray(materialProp) ? materialProp : [materialProp];
    for (const material of materials) {
      disposeMaterialResources(material);
    }
  });
}

/**
 * Disposes a single Three.js material and any texture maps referenced on its properties.
 */
function disposeMaterialResources(material: THREE.Material): void {
  const record = material as unknown as Record<string, unknown>;
  for (const value of Object.values(record)) {
    if (value && typeof value === 'object' && 'isTexture' in value && typeof (value as THREE.Texture).dispose === 'function') {
      if ((value as THREE.Texture).userData?.[SHARED_RESOURCE_FLAG]) continue;
      (value as THREE.Texture).dispose();
    }
  }
  if (typeof material.dispose === 'function') {
    material.dispose();
  }
}
