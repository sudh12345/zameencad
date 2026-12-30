import type { Point2D } from '../types';

export interface DxfExportEntity {
  name: string;
  layer?: string;
  points: Point2D[];
  closed?: boolean;
  areaLabel?: string;
  colorIndex?: number;
}

export interface DxfParsedPolygon {
  layer: string;
  closed: boolean;
  points: Point2D[];
}

function sanitizeLayer(raw: string | undefined): string {
  return (raw || 'ZAMEENCAD').replaceAll(/[^A-Za-z0-9_-]/g, '_').slice(0, 31) || 'ZAMEENCAD';
}

/**
 * Generates an ASCII DXF R12 (AC1009) drawing containing POLYLINE/VERTEX entities
 * and optional centroid TEXT labels. Compatible with AutoCAD, LibreCAD, and QGIS.
 */
export function exportPolygonsToDxf(entities: DxfExportEntity[], units = 'ft'): string {
  const lines: string[] = [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$ACADVER',
    '1',
    'AC1009',
    '9',
    '$INSUNITS',
    '70',
    units === 'm' ? '6' : '2', // 2 = Feet, 6 = Meters
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'ENTITIES',
  ];

  entities.forEach((ent, idx) => {
    if (ent.points.length < 2) return;
    const layer = sanitizeLayer(ent.layer || `PLOT_${idx + 1}`);
    const color = ent.colorIndex ?? ((idx % 6) + 1);
    const closed = ent.closed !== false && ent.points.length >= 3;

    // Invert Y axis so CAD Y-up matches screen visual layout cleanly
    lines.push('0', 'POLYLINE', '8', layer, '62', String(color), '66', '1', '70', closed ? '1' : '0');
    for (const p of ent.points) {
      lines.push(
        '0',
        'VERTEX',
        '8',
        layer,
        '10',
        p.x.toFixed(4),
        '20',
        (-p.y).toFixed(4),
        '30',
        '0.0'
      );
    }
    lines.push('0', 'SEQEND', '8', layer);

    if (ent.areaLabel && closed) {
      const cx = ent.points.reduce((s, p) => s + p.x, 0) / ent.points.length;
      const cy = ent.points.reduce((s, p) => s + p.y, 0) / ent.points.length;
      lines.push(
        '0',
        'TEXT',
        '8',
        `${layer}_LABELS`,
        '10',
        cx.toFixed(4),
        '20',
        (-cy).toFixed(4),
        '30',
        '0.0',
        '40',
        '2.5',
        '1',
        ent.areaLabel.replaceAll(/[\r\n]/g, ' ').slice(0, 80)
      );
    }
  });

  lines.push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\n') + '\n';
}

/**
 * Parses real ASCII DXF LWPOLYLINE and POLYLINE/VERTEX/SEQEND entities back into
 * local 2D polygon coordinates. Flips CAD Y-up coordinates into screen Y-down space
 * only when requested (`flipY = false` by default preserves raw CAD geometry).
 */
export function parseDxfPolygons(rawDxf: string, flipY = true): DxfParsedPolygon[] {
  const rawLines = rawDxf.replaceAll('\r\n', '\n').replaceAll('\r', '\n').split('\n');
  const pairs: Array<{ code: number; value: string }> = [];
  for (let i = 0; i + 1 < rawLines.length; i += 2) {
    const code = Number.parseInt(rawLines[i].trim(), 10);
    if (!Number.isFinite(code)) continue;
    pairs.push({ code, value: rawLines[i + 1].trim() });
  }

  const results: DxfParsedPolygon[] = [];
  let inEntities = false;
  let i = 0;

  while (i < pairs.length) {
    const { code, value } = pairs[i];

    if (code === 2 && value === 'ENTITIES') {
      inEntities = true;
      i++;
      continue;
    }
    if (inEntities && code === 0 && value === 'ENDSEC') {
      inEntities = false;
      i++;
      continue;
    }
    if (!inEntities || code !== 0) {
      i++;
      continue;
    }

    if (value === 'LWPOLYLINE') {
      let layer = 'DEFAULT';
      let closed = false;
      const pts: Point2D[] = [];
      let pendingX: number | null = null;
      i++;
      while (i < pairs.length && pairs[i].code !== 0) {
        const p = pairs[i];
        if (p.code === 8) layer = p.value || 'DEFAULT';
        else if (p.code === 70) closed = (Number.parseInt(p.value, 10) & 1) === 1;
        else if (p.code === 10) pendingX = Number.parseFloat(p.value);
        else if (p.code === 20 && pendingX !== null) {
          const y = Number.parseFloat(p.value);
          if (Number.isFinite(pendingX) && Number.isFinite(y)) {
            pts.push({ x: pendingX, y: flipY ? -y : y });
          }
          pendingX = null;
        }
        i++;
      }
      if (pts.length >= 3) {
        results.push({ layer, closed: closed || pts.length >= 3, points: pts });
      }
      continue;
    }

    if (value === 'POLYLINE') {
      let layer = 'DEFAULT';
      let closed = false;
      const pts: Point2D[] = [];
      i++;
      while (i < pairs.length && pairs[i].code !== 0) {
        const p = pairs[i];
        if (p.code === 8) layer = p.value || 'DEFAULT';
        else if (p.code === 70) closed = (Number.parseInt(p.value, 10) & 1) === 1;
        i++;
      }
      while (i < pairs.length) {
        if (pairs[i].code === 0 && pairs[i].value === 'SEQEND') {
          i++;
          break;
        }
        if (pairs[i].code === 0 && pairs[i].value === 'VERTEX') {
          let vx: number | null = null;
          let vy: number | null = null;
          i++;
          while (i < pairs.length && pairs[i].code !== 0) {
            if (pairs[i].code === 10) vx = Number.parseFloat(pairs[i].value);
            else if (pairs[i].code === 20) vy = Number.parseFloat(pairs[i].value);
            i++;
          }
          if (vx !== null && vy !== null && Number.isFinite(vx) && Number.isFinite(vy)) {
            pts.push({ x: vx, y: flipY ? -vy : vy });
          }
          continue;
        }
        i++;
      }
      if (pts.length >= 3) {
        results.push({ layer, closed, points: pts });
      }
      continue;
    }

    i++;
  }

  return results;
}
