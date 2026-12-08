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
 * Live 3D orthographic turntable for HardwareWorkshop and Rogue OS.
 * Supports transparent stage rendering (alpha: true) over Substrata room backdrops and a
 * wireframe hologram telemetry mode for Rogue OS.
 */
@Component({
  selector: 'app-drone-turntable',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div data-testid="drone-turntable"
         [attr.data-mode]="mode()"
         class="sx-well relative w-full overflow-hidden select-none border transition-colors"
         [ngClass]="mode() === 'hologram'
           ? 'sx-accent-emerald h-40 sm:h-44 bg-emerald-950/20 border-emerald-500/45 substrata-scanlines'
           : 'sx-accent-cyan h-48 sm:h-56 bg-black/25 border-cyan-500/40 shadow-[inset_0_-40px_60px_-30px_rgba(34,211,238,0.14)]'">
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
          <div class="text-xs font-bold uppercase tracking-widest"
               [ngClass]="mode() === 'hologram' ? 'text-emerald-300' : 'text-cyan-300'">
            {{ shuriken()?.formDesign?.name || 'SHURIKEN' }} {{ mode() === 'hologram' ? 'WIREFRAME' : 'CHASSIS' }}
          </div>
          <div class="text-[11px] mt-1"
               [ngClass]="mode() === 'hologram' ? 'text-emerald-400/80' : 'text-cyan-400/80'">
            {{ shuriken()?.hull?.name || 'Base Hull' }} // {{ shuriken()?.blade?.damageType || 'SLASHING' }}
          </div>
        </div>
      }

      <div class="pointer-events-none absolute top-2 left-2 flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
        <span data-testid="turntable-form-badge"
              class="px-1.5 py-0.5 bg-black/75 border uppercase font-bold"
              [ngClass]="mode() === 'hologram' ? 'border-emerald-500/70 text-emerald-300' : 'border-cyan-500/70 text-cyan-300'">
          {{ shuriken()?.formDesign?.name || 'SHURIKEN' }}
        </span>
        <span data-testid="turntable-role-badge"
              class="px-1.5 py-0.5 bg-black/75 border border-amber-500/60 text-amber-200 uppercase font-bold">
          {{ roleShortLabel[shuriken()?.coordinationMode || 'SOLO'] }}
        </span>
        @if (hasShield()) {
          <span class="px-1.5 py-0.5 bg-black/75 border border-sky-500/70 text-sky-300 uppercase font-bold">
            SHIELD
          </span>
        }
        @if (mode() === 'hologram') {
          <span class="px-1.5 py-0.5 bg-emerald-950/80 border border-emerald-400/70 text-emerald-300 uppercase font-bold">
            WIREFRAME HUD
          </span>
        }
      </div>

      <div class="pointer-events-none absolute bottom-2 right-2 text-[10px] font-mono uppercase bg-black/70 px-1.5 py-0.5 border"
           [ngClass]="mode() === 'hologram' ? 'text-emerald-400 border-emerald-800/60' : 'text-cyan-400 border-cyan-900/60'">
        {{ mode() === 'hologram' ? 'TELEMETRY RIG // DRAG' : '3D LIVE STAGE // DRAG' }}
      </div>
    </div>
  `,
  styles: [':host { display: block; width: 100%; }'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DroneTurntableComponent implements AfterViewInit, OnDestroy {
  private readonly meshFactory = inject(UnitMeshFactoryService);

  shuriken = input<Shuriken | null>(null);
  mode = input<'solid' | 'hologram'>('solid');
  transparent = input<boolean>(true);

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
  private renderedMode: 'solid' | 'hologram' = 'solid';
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
      const currentMode = this.mode();
      const useAlpha = this.transparent();
      if (this.THREE && this.scene) {
        this.scene.background = useAlpha
          ? null
          : new this.THREE.Color(ARENA_3D_CONFIG.SCENE.BACKGROUND_HEX);
        if (profile) {
          this.rebuildRig(this.THREE, this.scene, profile, currentMode);
        }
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
      const height = Math.max(1, canvasEl.clientHeight || 192);
      const aspect = width / height;

      const renderer = new THREE.WebGLRenderer({
        canvas: canvasEl,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance'
      });
      renderer.setPixelRatio(
        Math.min(window.devicePixelRatio || 1, ARENA_3D_CONFIG.SCENE.MAX_DEVICE_PIXEL_RATIO)
      );
      renderer.setClearColor(0x000000, 0);
      renderer.setSize(width, height, false);

      const scene = new THREE.Scene();
      scene.background = this.transparent()
        ? null
        : new THREE.Color(ARENA_3D_CONFIG.SCENE.BACKGROUND_HEX);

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
        new THREE.AmbientLight(light.AMBIENT_HEX, 1.25),
        new THREE.HemisphereLight(light.HEMI_SKY_HEX, light.HEMI_GROUND_HEX, 0.95),
        (() => {
          const key = new THREE.DirectionalLight(light.KEY_HEX, 1.55);
          key.position.set(60, 110, 80);
          return key;
        })(),
        (() => {
          const rim = new THREE.DirectionalLight(light.RIM_HEX, 1.35);
          rim.position.set(-80, 45, -70);
          return rim;
        })()
      );

      // Holographic pedestal projection rings over workbench backdrop
      const isHolo = this.mode() === 'hologram';
      const outerPedestalGeo = new THREE.RingGeometry(19.5, 21.5, 32);
      outerPedestalGeo.rotateX(-Math.PI / 2);
      const outerPedestal = new THREE.Mesh(
        outerPedestalGeo,
        new THREE.MeshBasicMaterial({
          color: isHolo ? 0x10b981 : 0x22d3ee,
          transparent: true,
          opacity: isHolo ? 0.55 : 0.48,
          side: THREE.DoubleSide
        })
      );
      outerPedestal.position.y = -11;

      const innerPedestalGeo = new THREE.CircleGeometry(19, 32);
      innerPedestalGeo.rotateX(-Math.PI / 2);
      const innerPedestal = new THREE.Mesh(
        innerPedestalGeo,
        new THREE.MeshBasicMaterial({
          color: isHolo ? 0x064e3b : 0x083344,
          transparent: true,
          opacity: 0.24,
          wireframe: isHolo,
          side: THREE.DoubleSide
        })
      );
      innerPedestal.position.y = -11.3;
      scene.add(outerPedestal, innerPedestal);

      this.THREE = THREE;
      this.renderer = renderer;
      this.scene = scene;
      this.camera = camera;
      this.webglReady.set(true);

      const initialProfile = this.visualProfile();
      if (initialProfile) {
        this.rebuildRig(THREE, scene, initialProfile, this.mode());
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
    profile: ReturnType<typeof buildShurikenVisualProfile>,
    renderMode: 'solid' | 'hologram'
  ): void {
    const nextKey = getVisualProfileKey(profile);
    if (this.rig && this.rig.profileKey === nextKey && this.renderedMode === renderMode) {
      return;
    }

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

    if (renderMode === 'hologram') {
      this.applyHologramWireframe(THREE, rig);
    }

    scene.add(rig.root);
    this.rig = rig;
    this.renderedMode = renderMode;
  }

  /**
   * Converts rig meshes into glowing emerald/cyan wireframe hologram materials for Rogue OS telemetry.
   */
  private applyHologramWireframe(THREE: ThreeModule, rig: UnitVisualRig): void {
    rig.shadowMesh.visible = false;
    rig.spinGroup.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      const isCore = mesh === rig.coreMesh;
      const previous = mesh.material;
      if (Array.isArray(previous)) {
        previous.forEach((mat) => mat.dispose());
      } else {
        previous?.dispose();
      }
      mesh.material = new THREE.MeshBasicMaterial({
        color: isCore ? 0xf59e0b : 0x10b981,
        wireframe: true,
        transparent: true,
        opacity: isCore ? 0.95 : 0.82
      });
    });

    const shieldMat = rig.shieldMesh.material as THREE.MeshStandardMaterial;
    if (shieldMat) {
      shieldMat.wireframe = true;
      shieldMat.opacity = 0.38;
      shieldMat.color.setHex(0x22d3ee);
    }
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
