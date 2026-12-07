import { Injectable } from '@angular/core';
import { CombatEntity } from '../models/combat-model';
import { SQUAD_RENDER_CONFIG } from '../utils/squad-display.utils';

/**
 * Pure Canvas 2D sub-renderer for multi-drone squad visuals: Master/Slave tethers,
 * role rings, Chaos Mode flicker, unit index badges, and destroyed wrecks.
 */
@Injectable({ providedIn: 'root' })
export class ArenaSquadRendererService {
  /**
   * Draws dashed command tethers between active SLAVE drones and their active MASTER,
   * hiding tethers whenever either unit is destroyed, withdrawn, or in Chaos Mode.
   */
  public drawTethers(
    ctx: CanvasRenderingContext2D,
    entities: CombatEntity[],
    perspectiveScaleY: number
  ): void {
    const activeById = new Map<string, CombatEntity>();
    for (const entity of entities) {
      if (entity.type === 'PLAYER' && entity.stats.hp > 0 && entity.state !== 'WITHDRAWN') {
        activeById.set(entity.id, entity);
      }
    }

    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = SQUAD_RENDER_CONFIG.masterColor;
    ctx.globalAlpha = SQUAD_RENDER_CONFIG.tetherAlpha;

    for (const entity of entities) {
      if (
        entity.type !== 'PLAYER' ||
        entity.squadRole !== 'SLAVE' ||
        !entity.masterId ||
        entity.stats.hp <= 0 ||
        entity.state === 'WITHDRAWN' ||
        (entity.chaosTimer ?? 0) > 0
      ) {
        continue;
      }

      const master = activeById.get(entity.masterId);
      if (!master) continue;

      const slaveY = (entity.position.y - entity.z) * perspectiveScaleY;
      const masterY = (master.position.y - master.z) * perspectiveScaleY;

      ctx.beginPath();
      ctx.moveTo(entity.position.x, slaveY);
      ctx.lineTo(master.position.x, masterY);
      ctx.stroke();
    }

    ctx.setLineDash([]);
    ctx.restore();
  }

  /**
   * Draws role-distinguishing silhouettes (MASTER outer ring + diamond, SLAVE accent dot)
   * so squad hierarchy stays legible at mobile scale without reading text.
   */
  public drawRoleCue(
    ctx: CanvasRenderingContext2D,
    entity: CombatEntity,
    bodyY: number,
    perspectiveScaleY: number
  ): void {
    if (entity.type !== 'PLAYER') return;

    if (entity.squadRole === 'MASTER') {
      const ringRadius = entity.radius + SQUAD_RENDER_CONFIG.roleRingOffset;
      ctx.save();
      ctx.beginPath();
      ctx.strokeStyle = SQUAD_RENDER_CONFIG.masterColor;
      ctx.lineWidth = 2;
      ctx.ellipse(
        entity.position.x,
        bodyY,
        ringRadius,
        ringRadius * perspectiveScaleY,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();

      // Crown diamond above the Master body
      const topY = bodyY - ringRadius * perspectiveScaleY - 4;
      ctx.fillStyle = SQUAD_RENDER_CONFIG.masterColor;
      ctx.beginPath();
      ctx.moveTo(entity.position.x, topY - 4);
      ctx.lineTo(entity.position.x + 4, topY);
      ctx.lineTo(entity.position.x, topY + 4);
      ctx.lineTo(entity.position.x - 4, topY);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    if (entity.squadRole === 'SLAVE') {
      ctx.save();
      ctx.fillStyle = SQUAD_RENDER_CONFIG.slaveColor;
      ctx.beginPath();
      ctx.arc(
        entity.position.x + entity.radius * 0.7,
        bodyY - entity.radius * perspectiveScaleY * 0.7,
        3,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();
    }
  }

  /**
   * Draws a high-frequency magenta flicker ring while a SLAVE is in 5s Chaos Mode.
   */
  public drawChaosCue(
    ctx: CanvasRenderingContext2D,
    entity: CombatEntity,
    bodyY: number,
    timeElapsed: number,
    perspectiveScaleY: number
  ): void {
    if (entity.state === 'WITHDRAWN' || entity.stats.hp <= 0 || (entity.chaosTimer ?? 0) <= 0) {
      return;
    }
    if (Math.floor(timeElapsed * SQUAD_RENDER_CONFIG.chaosFlickerHz) % 2 !== 0) return;

    const ringRadius = entity.radius + 5;
    ctx.save();
    ctx.beginPath();
    ctx.strokeStyle = SQUAD_RENDER_CONFIG.chaosColor;
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 3]);
    ctx.ellipse(
      entity.position.x,
      bodyY,
      ringRadius,
      ringRadius * perspectiveScaleY,
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  /**
   * Renders the compact bay number (`1`–`5`) or hostile index (`H1`–`H3`) inside the unit body.
   */
  public drawIndexBadge(
    ctx: CanvasRenderingContext2D,
    label: string,
    x: number,
    bodyY: number
  ): void {
    ctx.save();
    ctx.fillStyle = '#000000';
    ctx.font = SQUAD_RENDER_CONFIG.badgeFont;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, bodyY);
    ctx.restore();
  }

  /**
   * Draws a muted ground wreck marker for destroyed player drones without cluttering active units.
   */
  public drawWreck(
    ctx: CanvasRenderingContext2D,
    entity: CombatEntity,
    perspectiveScaleY: number
  ): void {
    const x = entity.position.x;
    const groundY = entity.position.y * perspectiveScaleY;
    const halfSize = Math.max(6, entity.radius * 0.6);

    ctx.save();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - halfSize, groundY - halfSize * perspectiveScaleY);
    ctx.lineTo(x + halfSize, groundY + halfSize * perspectiveScaleY);
    ctx.moveTo(x + halfSize, groundY - halfSize * perspectiveScaleY);
    ctx.lineTo(x - halfSize, groundY + halfSize * perspectiveScaleY);
    ctx.stroke();
    ctx.restore();
  }
}
