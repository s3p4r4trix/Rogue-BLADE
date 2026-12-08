import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild
} from '@angular/core';
import type * as THREE from 'three';
import { ARENA_3D_CONFIG } from '../constants/arena-3d-config';
import { Shuriken } from '../models/hardware-model';
import { UnitVisualRig } from '../models/visual-rig-model';
import { buildShurikenVisualProfile } from '../services/shuriken-stats.service';
import { UnitMeshFactoryService, getVisualProfileKey } from '../services/unit-mesh-factory.service';
import { SQUAD_ROLE_SHORT_LABEL } from '../utils/squad-display.utils';
import { ThreeModule, disposeObject3D, isWebGLAvailable, loadThreeModule } from '../utils/three-loader.utils';

/**
 * Compact live 3D orthographic turntable for HardwareWorkshop.
 * Reuses UnitMeshFactoryService and lazy-loaded Three.js so swapping Form, Hull, Blade,
 * Shield, or Role immediately rebuilds the exact combat rig without bloating the initial bundle.
 */
@Component({
  selector: 'app-drone-turntable',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div data-testid="drone-turntable"
         class="relative w-full h-44 sm:h-48 bg-[#050711] border border-blue-800/70 rounded overflow-hidden select-none">
      <canvas #turntableCanvas
              data-testid="drone-turntable-canvas"
              class="block w-full h-full cursor-grab active:cursor-grabbing"
              (pointerdown)="onPointerDown($event)"
              (pointermove)="onPointerMove($event)"
              (pointerup)="onPointerUp()"
              (pointercancel)="onPointerUp()"
              (pointerleave)="onPointerUp()"></canvas>

      @if (!webglReady()) {
        <div data-testid="turntable-fallback"
             class="absolute inset-0 flex flex-col items-center justify-center text-center px-3 pointer-events-none">
          <div class="text-xs font-bold uppercase tracking-widest text-cyan-400">
            {{ shuriken()?.formDesign?.name || 'SHURIKEN' }} CHASSIS
          </div>
          <div class="text-[11px] text-blue-400 mt-1">
            {{ shuriken()?.hull?.name || 'Base Hull' }} // {{ shuriken()?.blade?.damageType || 'SLASHING' }}
          </div>
        </div>
      }

      <div class="pointer-events-none absolute top-2 left-2 flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
        <span data-testid="turntable-form-badge"
              class="px-1.5 py-0.5 bg-black/80 border border-cyan-700 text-cyan-300 uppercase font-bold">
          {{ shuriken()?.formDesign?.name || 'SHURIKEN' }}
        </span>
        <span data-testid="turntable-role-badge"
              class="px-1.5 py-0.5 bg-black/80 border border-blue-700 text-blue-200 uppercase font-bold">
          {{ roleShortLabel[shuriken()?.coordinationMode || 'SOLO'] }}
        </span>
        @if (hasShield()) {
          <span class="px-1.5 py-0.5 bg-black/80 border border-sky-500/70 text-sky-300 uppercase font-bold">
            SHIELD
          </span>
        }
      </div>

      <div class="pointer-events-none absolute bottom-2 right-2 text-[10px] font-mono text-blue-500 uppercase bg-black/70 px-1.5 py-0.5 border border-blue-900/50">
        3D LIVE PREVIEW // DRAG
      </div>
    </div>
  `,
  styles: [':host { display: block; width: 100%; }'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DroneTurntableComponent implements AfterViewInit, OnDestroy {
  private readonly meshFactory = inject(UnitMeshFactoryService);

  shuriken = input<Shuriken | null>(null);

  protected readonly roleShortLabel = SQUAD_ROLE_SHORT_LABEL;
  readonly webglReady = signal(false);

  readonly visualProfile = computed(() => {
    const current = this.shuriken();
    return current ? buildShurikenVisualProfile(current) : null;
  });
  readonly hasShield = computed(() => this.visualProfile()?.hasShieldCap ?? false);

  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('turntableCanvas');

  private THREE: ThreeModule | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.OrthographicCamera | null = null;
  private rig: UnitVisualRig | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private animationFrameId: number | null = null;
  private lastTimestamp = 0;
  private elapsedSeconds = 0;
  private userYaw = 0;
  private isDragging = false;
  private lastPointerX = 0;
  private isDestroyed = false;

  constructor() {
    effect(() => {
      const profile = this.visualProfile();
      if (this.THREE && this.scene && profile) {
        this.rebuildRig(this.THREE, this.scene, profile);
      }
    });
  }

  ngAfterViewInit(): void {
    const canvasEl = this.canvas()?.nativeElement;
    if (!canvasEl || !isWebGLAvailable(canvasEl)) {
      return;
    }

    void this.initScene(canvasEl);
  }

  ngOnDestroy(): void {
    this.isDestroyed = true;
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.disposeScene();
  }

  onPointerDown(event: PointerEvent): void {
    this.isDragging = true;
    this.lastPointerX = event.clientX;
  }

  onPointerMove(event: PointerEvent): void {
    if (!this.isDragging) return;
    const dx = event.clientX - this.lastPointerX;
    this.lastPointerX = event.clientX;
    this.userYaw += dx * ARENA_3D_CONFIG.TURNTABLE.DRAG_SENSITIVITY;
  }

  onPointerUp(): void {
    this.isDragging = false;
  }

  private async initScene(canvasEl: HTMLCanvasElement): Promise<void> {
    try {
      const THREE = await loadThreeModule();
      if (this.isDestroyed) return;

      const width = Math.max(1, canvasEl.clientWidth || 320);
      const height = Math.max(1, canvasEl.clientHeight || 176);
      const aspect = width / height;

      const renderer = new THREE.WebGLRenderer({
        canvas: canvasEl,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance'
      });
      renderer.setPixelRatio(
        Math.min(window.devicePixelRatio || 1, ARENA_3D_CONFIG.SCENE.MAX_DEVICE_PIXEL_RATIO)
      );
      renderer.setSize(width, height, false);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(ARENA_3D_CONFIG.SCENE.BACKGROUND_HEX);

      const frustum = ARENA_3D_CONFIG.TURNTABLE.FRUSTUM_HALF_SIZE;
      const camera = new THREE.OrthographicCamera(
        -frustum * aspect,
        frustum * aspect,
        frustum,
        -frustum,
        1,
        500
      );
      const camPos = ARENA_3D_CONFIG.TURNTABLE.CAMERA_POSITION;
      const lookAt = ARENA_3D_CONFIG.TURNTABLE.CAMERA_LOOK_AT;
      camera.position.set(camPos.x, camPos.y, camPos.z);
      camera.lookAt(lookAt.x, lookAt.y, lookAt.z);

      const light = ARENA_3D_CONFIG.LIGHTING;
      scene.add(
        new THREE.AmbientLight(light.AMBIENT_HEX, 1.15),
        new THREE.HemisphereLight(light.HEMI_SKY_HEX, light.HEMI_GROUND_HEX, 0.9),
        (() => {
          const key = new THREE.DirectionalLight(light.KEY_HEX, 1.45);
          key.position.set(60, 110, 80);
          return key;
        })(),
        (() => {
          const rim = new THREE.DirectionalLight(light.RIM_HEX, 1.25);
          rim.position.set(-80, 45, -70);
          return rim;
        })()
      );

      // Subtle cyber turntable pedestal rings
      const outerPedestalGeo = new THREE.RingGeometry(20, 21.5, 32);
      outerPedestalGeo.rotateX(-Math.PI / 2);
      const outerPedestal = new THREE.Mesh(
        outerPedestalGeo,
        new THREE.MeshBasicMaterial({
          color: 0x22d3ee,
          transparent: true,
          opacity: 0.35,
          side: THREE.DoubleSide
        })
      );
      outerPedestal.position.y = -11;

      const innerPedestalGeo = new THREE.CircleGeometry(19.5, 32);
      innerPedestalGeo.rotateX(-Math.PI / 2);
      const innerPedestal = new THREE.Mesh(
        innerPedestalGeo,
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          metalness: 0.7,
          roughness: 0.4
        })
      );
      innerPedestal.position.y = -11.4;
      scene.add(outerPedestal, innerPedestal);

      this.THREE = THREE;
      this.renderer = renderer;
      this.scene = scene;
      this.camera = camera;
      this.webglReady.set(true);

      const initialProfile = this.visualProfile();
      if (initialProfile) {
        this.rebuildRig(THREE, scene, initialProfile);
      }
      this.observeResize(canvasEl);
      this.animationFrameId = requestAnimationFrame((ts) => this.animate(ts));
    } catch {
      this.disposeScene();
    }
  }

  private rebuildRig(
    THREE: ThreeModule,
    scene: THREE.Scene,
    profile: ReturnType<typeof buildShurikenVisualProfile>
  ): void {
    const nextKey = getVisualProfileKey(profile);
    if (this.rig && this.rig.profileKey === nextKey) return;

    if (this.rig) {
      scene.remove(this.rig.root);
      this.rig.dispose();
      this.rig = null;
    }

    const scaledProfile = { ...profile, radius: 11 };
    const rig = this.meshFactory.createUnitRig(THREE, scaledProfile);
    rig.root.position.set(0, 3, 0);
    rig.shadowMesh.position.y = -13.8;
    rig.shieldMesh.visible = profile.hasShieldCap;
    if (rig.roleRingMesh) {
      rig.roleRingMesh.visible = true;
    }
    scene.add(rig.root);
    this.rig = rig;
  }

  private observeResize(canvasEl: HTMLCanvasElement): void {
    if (typeof ResizeObserver === 'undefined') return;
    this.resizeObserver = new ResizeObserver(() => {
      if (!this.renderer || !this.camera) return;
      const width = Math.max(1, canvasEl.clientWidth);
      const height = Math.max(1, canvasEl.clientHeight);
      const aspect = width / height;
      const frustum = ARENA_3D_CONFIG.TURNTABLE.FRUSTUM_HALF_SIZE;
      this.camera.left = -frustum * aspect;
      this.camera.right = frustum * aspect;
      this.camera.top = frustum;
      this.camera.bottom = -frustum;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height, false);
    });
    this.resizeObserver.observe(canvasEl);
  }

  private animate(timestamp: number): void {
    if (this.isDestroyed || !this.renderer || !this.scene || !this.camera) return;

    if (!this.lastTimestamp) this.lastTimestamp = timestamp;
    const dt = Math.min(0.05, Math.max(0.001, (timestamp - this.lastTimestamp) / 1000));
    this.lastTimestamp = timestamp;
    this.elapsedSeconds += dt;

    if (this.rig) {
      if (!this.isDragging) {
        this.userYaw += ARENA_3D_CONFIG.TURNTABLE.AUTO_ROTATE_RAD_PER_SEC * dt;
      }
      const bob = Math.sin(this.elapsedSeconds * 2.6) * 2.0;
      this.rig.root.position.y = 3 + bob;
      this.rig.shadowMesh.position.y = -(3 + bob) - 10.8;
      this.rig.spinGroup.rotation.y = this.userYaw;

      if (this.rig.roleRingMesh) {
        this.rig.roleRingMesh.rotation.y = -this.elapsedSeconds * 1.1;
      }
      if (this.rig.shieldMesh.visible) {
        const pulse = 1 + Math.sin(this.elapsedSeconds * 3.5) * 0.03;
        this.rig.shieldMesh.scale.setScalar(pulse);
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.animationFrameId = requestAnimationFrame((next) => this.animate(next));
  }

  private disposeScene(): void {
    if (this.rig) {
      this.scene?.remove(this.rig.root);
      this.rig.dispose();
      this.rig = null;
    }
    if (this.scene) {
      disposeObject3D(this.scene);
      this.scene.clear();
    }
    if (this.renderer) {
      this.renderer.dispose();
    }
    this.THREE = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.webglReady.set(false);
  }
}
