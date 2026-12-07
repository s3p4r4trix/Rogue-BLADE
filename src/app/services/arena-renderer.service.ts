import { Injectable, inject } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { AABB, CombatEntity, Projectile, PulseEffect } from '../models/combat-model';
import { SQUAD_RENDER_CONFIG, getDroneStatusLabel } from '../utils/squad-display.utils';
import { getBayNumber } from '../utils/squad-link.utils';
import { VectorMath } from '../utils/vector-math.utils';
import { ArenaSquadRendererService } from './arena-squad-renderer.service';

export interface ArenaRenderFrame {
  entities: CombatEntity[];
  obstacles: AABB[];
  projectiles: Projectile[];
  pulses: PulseEffect[];
  showTacticalOverlays: boolean;
  timeElapsed: number;
}

/**
 * Pure Canvas 2D renderer for the 3/4 isometric-lite combat arena.
 * Separated from CombatArenaComponent to respect SRP and keep component logic compact.
 */
@Injectable({ providedIn: 'root' })
export class ArenaRendererService {
  private readonly squadRenderer = inject(ArenaSquadRendererService);

  public readonly perspectiveScaleY = 0.7;
  public readonly arenaSize = COMBAT_CONFIG.ARENA_SIZE;

  /**
   * Renders one complete frame onto the 800x800 arena canvas.
   */
  public drawFrame(ctx: CanvasRenderingContext2D, frame: ArenaRenderFrame): void {
    ctx.clearRect(0, 0, this.arenaSize, this.arenaSize);

    ctx.strokeStyle = 'rgba(34, 211, 238, 0.2)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0, 0, this.arenaSize, this.arenaSize * this.perspectiveScaleY);

    this.drawObstacles(ctx, frame.obstacles);
    this.squadRenderer.drawTethers(ctx, frame.entities, this.perspectiveScaleY);

    const badgeLabels = this.buildIndexLabels(frame.entities);
    const sortedEntities = [...frame.entities].sort((a, b) => {
      const sortA = a.position.y - a.z * this.perspectiveScaleY;
      const sortB = b.position.y - b.z * this.perspectiveScaleY;
      return sortA - sortB;
    });

    for (const entity of sortedEntities) {
      this.drawEntity(ctx, entity, badgeLabels.get(entity.id) ?? '', frame.timeElapsed);
    }

    if (frame.showTacticalOverlays) {
      this.drawTacticalOverlays(ctx, frame.entities, frame.obstacles);
    } else {
      this.drawStrikeReadyBadges(ctx, frame.entities);
    }

    this.drawProjectiles(ctx, frame.projectiles);
    this.drawPulses(ctx, frame.pulses);
  }

  private drawObstacles(ctx: CanvasRenderingContext2D, obstacles: AABB[]): void {
    for (const obs of obstacles) {
      const renderY = obs.y * this.perspectiveScaleY;
      const renderHeight = obs.height * this.perspectiveScaleY;
      const zOffset = (obs.zHeight || 0) * this.perspectiveScaleY;

      ctx.fillStyle = '#1e293b';
      ctx.fillRect(obs.x, renderY - zOffset, obs.width, renderHeight + zOffset);

      ctx.fillStyle = '#334155';
      ctx.fillRect(obs.x, renderY - zOffset, obs.width, renderHeight);

      ctx.strokeStyle = 'rgba(34, 211, 238, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(obs.x, renderY - zOffset, obs.width, renderHeight);
      ctx.strokeRect(obs.x, renderY - zOffset, obs.width, renderHeight + zOffset);
    }
  }

  private buildIndexLabels(entities: CombatEntity[]): Map<string, string> {
    const labels = new Map<string, string>();
    let playerIndex = 0;
    let enemyIndex = 0;

    for (const entity of entities) {
      if (entity.type === 'PLAYER') {
        labels.set(entity.id, String(getBayNumber(entity.id, playerIndex)));
        playerIndex++;
      } else {
        enemyIndex++;
        labels.set(entity.id, `H${enemyIndex}`);
      }
    }
    return labels;
  }

  private getPlayerBodyColor(entity: CombatEntity): string {
    if (entity.squadRole === 'MASTER') return SQUAD_RENDER_CONFIG.masterColor;
    if (entity.squadRole === 'SLAVE') return SQUAD_RENDER_CONFIG.slaveColor;
    return SQUAD_RENDER_CONFIG.soloColor;
  }

  private drawEntity(
    ctx: CanvasRenderingContext2D,
    entity: CombatEntity,
    badgeLabel: string,
    timeElapsed: number
  ): void {
    if (entity.type === 'PLAYER' && entity.stats.hp <= 0) {
      this.squadRenderer.drawWreck(ctx, entity, this.perspectiveScaleY);
      return;
    }

    const isWithdrawn = entity.state === 'WITHDRAWN';
    if (isWithdrawn) {
      ctx.save();
      ctx.globalAlpha = SQUAD_RENDER_CONFIG.withdrawnAlpha;
    }

    const x = entity.position.x;
    const groundY = entity.position.y * this.perspectiveScaleY;
    const bodyY = (entity.position.y - entity.z) * this.perspectiveScaleY;
    const radius = entity.radius;

    // Ground Shadow
    ctx.beginPath();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.ellipse(x, groundY, radius, radius * this.perspectiveScaleY, 0, 0, Math.PI * 2);
    ctx.fill();

    // Shield Barrier Ring
    if (entity.stats.shields > 0) {
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.lineWidth = 2;
      ctx.ellipse(
        x,
        bodyY,
        radius + 4,
        (radius + 4) * this.perspectiveScaleY,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }

    // Shield Flare Damage Immunity Aura
    if (!isWithdrawn && (entity.damageImmunityTimer || 0) > 0) {
      ctx.beginPath();
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 3]);
      ctx.ellipse(
        x,
        bodyY,
        radius + 8,
        (radius + 8) * this.perspectiveScaleY,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Body Sprite
    ctx.beginPath();
    if (entity.hitFlash > 0) {
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowBlur = 15;
      ctx.shadowColor = '#FFFFFF';
    } else {
      ctx.fillStyle =
        entity.type === 'PLAYER' ? this.getPlayerBodyColor(entity) : entity.color || '#ef4444';
      ctx.shadowBlur = 0;
    }

    ctx.ellipse(x, bodyY, radius, radius * this.perspectiveScaleY, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    this.squadRenderer.drawRoleCue(ctx, entity, bodyY, this.perspectiveScaleY);
    this.squadRenderer.drawChaosCue(ctx, entity, bodyY, timeElapsed, this.perspectiveScaleY);
    if (badgeLabel) {
      this.squadRenderer.drawIndexBadge(ctx, badgeLabel, x, bodyY);
    }

    // Facing Indicator
    const noseX = x + Math.cos(entity.rotation) * (radius + 4);
    const noseY = bodyY + Math.sin(entity.rotation) * (radius + 4) * this.perspectiveScaleY;
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.moveTo(x, bodyY);
    ctx.lineTo(noseX, noseY);
    ctx.stroke();

    // State & Active Gambit Badge
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.font = 'bold 10px "Courier New", monospace';
    ctx.textAlign = 'center';
    const label =
      entity.type === 'PLAYER'
        ? getDroneStatusLabel({
            state: entity.state,
            chaosTimer: entity.chaosTimer,
            iffGlitchTimer: entity.iffGlitchTimer,
            activeGambit: entity.activeGambit,
            hp: entity.stats.hp
          })
        : entity.activeGambit
          ? `${entity.activeGambit.actionId.replace('act_', '').toUpperCase()}`
          : entity.state;
    ctx.fillText(label, x, bodyY - 18);

    if (isWithdrawn) {
      ctx.restore();
    }
  }

  private drawStrikeReadyBadges(ctx: CanvasRenderingContext2D, entities: CombatEntity[]): void {
    for (const entity of entities) {
      if (entity.type !== 'PLAYER' || entity.stats.hp <= 0 || entity.state === 'WITHDRAWN') {
        continue;
      }
      const currentSpeed = VectorMath.length(entity.velocity);
      const minStrikeSpeed = entity.stats.maxSpeed * COMBAT_CONFIG.PHYSICS.MIN_STRIKE_SPEED_RATIO;
      if (currentSpeed >= minStrikeSpeed && entity.state !== 'STRIKING') {
        const bodyY = (entity.position.y - entity.z) * this.perspectiveScaleY;
        ctx.beginPath();
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 2]);
        ctx.ellipse(
          entity.position.x,
          bodyY,
          entity.radius + 6,
          (entity.radius + 6) * this.perspectiveScaleY,
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  private drawTacticalOverlays(
    ctx: CanvasRenderingContext2D,
    entities: CombatEntity[],
    obstacles: AABB[]
  ): void {
    this.drawStrikeReadyBadges(ctx, entities);

    for (const entity of entities) {
      if (entity.stats.hp <= 0 || entity.state === 'WITHDRAWN') continue;
      const x = entity.position.x;
      const y = entity.position.y * this.perspectiveScaleY;
      const radarRadius = entity.stats.sensorRange || COMBAT_CONFIG.RANGES.RADAR_RANGE;
      const meleeRadius =
        COMBAT_CONFIG.RANGES.MELEE_RANGE_BASE + COMBAT_CONFIG.RANGES.MELEE_RANGE_BUFFER;

      ctx.setLineDash([4, 4]);

      if (entity.type === 'ENEMY') {
        const halfFovRad = (120 * Math.PI) / 360;
        const startAngle = entity.rotation - halfFovRad;
        const endAngle = entity.rotation + halfFovRad;

        ctx.beginPath();
        ctx.moveTo(x, y);
        const segments = 32;
        for (let i = 0; i <= segments; i++) {
          const angle = startAngle + (endAngle - startAngle) * (i / segments);
          const dir = { x: Math.cos(angle), y: Math.sin(angle) };
          let actualDist = radarRadius;

          for (const obs of obstacles) {
            if (entity.z >= (obs.zHeight ?? 0)) continue;
            const hit = VectorMath.intersectRayAABB(entity.position, dir, radarRadius, obs);
            if (hit && hit.distance < actualDist) actualDist = hit.distance;
          }

          ctx.lineTo(x + dir.x * actualDist, y + dir.y * actualDist * this.perspectiveScaleY);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(239, 68, 68, 0.04)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.2)';
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.14)';
        ctx.ellipse(x, y, radarRadius, radarRadius * this.perspectiveScaleY, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.strokeStyle =
        entity.type === 'PLAYER' ? 'rgba(34, 211, 238, 0.2)' : 'rgba(239, 68, 68, 0.2)';
      ctx.ellipse(x, y, meleeRadius, meleeRadius * this.perspectiveScaleY, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      if (entity.targetId) {
        const target = entities.find((e) => e.id === entity.targetId);
        if (target) {
          ctx.beginPath();
          ctx.strokeStyle = 'rgba(6, 182, 212, 0.2)';
          ctx.lineWidth = 1;
          ctx.moveTo(entity.position.x, (entity.position.y - entity.z) * this.perspectiveScaleY);
          ctx.lineTo(target.position.x, (target.position.y - target.z) * this.perspectiveScaleY);
          ctx.stroke();
        }
      }

      if (entity.state === 'SEARCHING' && entity.lastSeenPos) {
        const lx = entity.lastSeenPos.x;
        const ly = entity.lastSeenPos.y * this.perspectiveScaleY;
        ctx.strokeStyle = '#eab308';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(lx - 5, ly);
        ctx.lineTo(lx + 5, ly);
        ctx.moveTo(lx, ly - 5);
        ctx.lineTo(lx, ly + 5);
        ctx.stroke();
      }
    }
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, projectiles: Projectile[]): void {
    for (const p of projectiles) {
      const x = p.position.x;
      const y = p.position.y * this.perspectiveScaleY;
      const radius = p.radius || COMBAT_CONFIG.PHYSICS.PROJECTILE_RADIUS;
      const dir = VectorMath.normalize(p.velocity);

      ctx.save();
      ctx.beginPath();
      if (p.damageType === 'ENERGY') {
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#facc15';
        ctx.shadowBlur = 12;
        ctx.shadowColor = '#ef4444';
        ctx.moveTo(x - dir.x * 12, y - dir.y * 12 * this.perspectiveScaleY);
        ctx.lineTo(x, y);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawPulses(ctx: CanvasRenderingContext2D, pulses: PulseEffect[]): void {
    for (const p of pulses) {
      const progress = p.timer / p.duration;
      const alpha = 1 - progress;
      ctx.save();
      ctx.beginPath();
      ctx.strokeStyle = `rgba(34, 211, 238, ${alpha})`;
      ctx.lineWidth = 4 * (1 - progress);
      ctx.ellipse(
        p.x,
        p.y * this.perspectiveScaleY,
        p.radius,
        p.radius * this.perspectiveScaleY,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
      ctx.restore();
    }
  }
}
