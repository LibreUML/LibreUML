/**
 * export.service.ts — Konva-native image export (MAG-01.13 + MAG-01.14 + MAG-01.15)
 *
 * PNG: captures ALL nodes by temporarily resetting the stage transform so
 *      all content maps to screen (0,0), regardless of current pan/zoom.
 * SVG: the canvas replayed through a vector recorder (`stageToSvg`, ADR-0020),
 *      so it is the PNG's twin for every diagram type.
 * Both crop to what is actually painted (`measureStageContent`).
 * JSON export is unchanged (no canvas dependency).
 */

import type Konva from 'konva';
import type { ViewNode } from '../core/domain/vfs/vfs.types';
import type { ShapeDescriptor } from '../canvas/types/canvas.types';
import type { PackageViewModel } from '../adapters/view-models/node.view-model';
import { getShapeSize } from '../canvas/ShapeRouter';
import { getPackageShapeSize } from '../canvas/shapes/PackageShape';
import { stageToSvg, measureStageContent, hideEditorMarks } from '../canvas/export/stageToSvg';

export interface ExportImageOptions {
  fileName: string;
  format: 'png' | 'svg';
  scale: number;
  transparent: boolean;
  backgroundColor: string;
  bgPattern?: 'dots' | 'grid';  // Optional canvas pattern overlay
  nodes?: ViewNode[];            // Legacy: ViewNode positions for bounds (fallback only)
  shapes?: ShapeDescriptor[];   // Fallback bounds when the canvas has painted nothing measurable
}

const EXPORT_MARGIN = 50;

// Fallback dimensions used when shapes have no size info (legacy nodes path)
const NODE_WIDTH = 256;
const NODE_HEIGHT = 120;

interface DiagramBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Calculate bounding box from ShapeDescriptor[] using accurate per-shape dimensions.
 * Returns null for an empty diagram (falls back to viewport capture).
 */
function calculateBoundsFromShapes(shapes: ShapeDescriptor[]): DiagramBounds | null {
  if (shapes.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const shape of shapes) {
    let width: number;
    let height: number;

    if (shape.type === 'package') {
      if (shape.width !== undefined && shape.height !== undefined) {
        width = shape.width;
        height = shape.height;
      } else {
        ({ width, height } = getPackageShapeSize(shape.data as PackageViewModel));
      }
    } else {
      // Every kind answers through its descriptor (ADR-0009): no if-chain to forget a kind in.
      ({ width, height } = getShapeSize(shape.data));
    }

    minX = Math.min(minX, shape.x);
    minY = Math.min(minY, shape.y);
    maxX = Math.max(maxX, shape.x + width);
    maxY = Math.max(maxY, shape.y + height);
  }

  return {
    x: minX - EXPORT_MARGIN,
    y: minY - EXPORT_MARGIN,
    width: maxX - minX + EXPORT_MARGIN * 2,
    height: maxY - minY + EXPORT_MARGIN * 2,
  };
}

/**
 * Legacy bounds calculation from ViewNode[] (used when shapes are unavailable).
 */
function calculateDiagramBounds(nodes: ViewNode[]): DiagramBounds | null {
  if (nodes.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of nodes) {
    minX = Math.min(minX, node.x);
    minY = Math.min(minY, node.y);
    maxX = Math.max(maxX, node.x + (node.width ?? NODE_WIDTH));
    maxY = Math.max(maxY, node.y + (node.height ?? NODE_HEIGHT));
  }

  return {
    x: minX - EXPORT_MARGIN,
    y: minY - EXPORT_MARGIN,
    width: maxX - minX + EXPORT_MARGIN * 2,
    height: maxY - minY + EXPORT_MARGIN * 2,
  };
}

/**
 * Export the full diagram by temporarily resetting the stage transform so all
 * content is visible at scale=1, regardless of current pan/zoom position.
 *
 * Two additional steps run before the capture and are restored after:
 *  1. Culling bypass — direct children of all layers that are hidden by the
 *     viewport culler (visible=false) are force-shown so off-screen nodes
 *     appear in the export image.
 *  2. Background fill — if bgColor is provided the `.bg-rect` node's fill is
 *     temporarily changed from "transparent" to the canvas background color.
 *
 * All mutations are synchronous and restored in `finally`, so the browser
 * cannot paint the intermediate state before the viewport is restored.
 */
function exportWithTemporaryTransform(
  stage: Konva.Stage,
  bounds: DiagramBounds,
  pixelRatio: number,
  mimeType: string,
  bgColor?: string,
): string {
  const savedX = stage.x();
  const savedY = stage.y();
  const savedScaleX = stage.scaleX();
  const savedScaleY = stage.scaleY();
  const savedWidth = stage.width();
  const savedHeight = stage.height();

  // 1. Bypass viewport culling: show any hidden direct child of every layer
  const culledNodes: Konva.Node[] = [];
  for (const layer of stage.getLayers()) {
    for (const child of layer.children ?? []) {
      if (!child.visible()) {
        culledNodes.push(child);
        child.show();
      }
    }
  }

  // 2. Apply background: find the bg-rect and change its fill temporarily
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bgRect = stage.findOne('.bg-rect') as any;
  const savedBgFill: string | null = bgRect ? bgRect.fill() as string : null;
  if (bgRect && bgColor) {
    bgRect.fill(bgColor);
  }

  const restoreMarks = hideEditorMarks(stage);
  try {
    // Translate so the top-left diagram corner maps to screen (0, 0), scale = 1
    stage.position({ x: -bounds.x, y: -bounds.y });
    stage.scale({ x: 1, y: 1 });
    stage.width(bounds.width);
    stage.height(bounds.height);
    // Force a synchronous redraw with the new transform before capturing
    stage.draw();
    return stage.toDataURL({ pixelRatio, mimeType });
  } finally {
    // Restore background fill
    if (bgRect && savedBgFill !== null) {
      bgRect.fill(savedBgFill);
    }
    restoreMarks();
    // Restore culled nodes
    for (const node of culledNodes) {
      node.hide();
    }
    // Restore stage transform
    stage.position({ x: savedX, y: savedY });
    stage.scale({ x: savedScaleX, y: savedScaleY });
    stage.width(savedWidth);
    stage.height(savedHeight);
    stage.batchDraw();
  }
}

function drawExportPattern(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  pattern: 'dots' | 'grid',
  spacing: number,
): void {
  ctx.save();
  if (pattern === 'dots') {
    ctx.fillStyle = 'rgba(120, 128, 160, 0.65)';
    const r = Math.max(1, spacing / 26);
    for (let x = spacing; x < width; x += spacing) {
      for (let y = spacing; y < height; y += spacing) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    ctx.lineWidth = 0.5;
    // Minor lines
    ctx.strokeStyle = 'rgba(120, 128, 160, 0.2)';
    for (let x = spacing; x < width; x += spacing) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
    }
    for (let y = spacing; y < height; y += spacing) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    }
    // Major lines every 5
    ctx.strokeStyle = 'rgba(120, 128, 160, 0.5)';
    for (let x = 0; x <= width; x += spacing * 5) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
    }
    for (let y = 0; y <= height; y += spacing * 5) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    }
  }
  ctx.restore();
}

async function compositeWithPattern(
  stage: Konva.Stage,
  bounds: DiagramBounds,
  bgColor: string,
  pattern: 'dots' | 'grid',
  pixelRatio: number,
): Promise<string> {
  const konvaDataUrl = exportWithTemporaryTransform(stage, bounds, pixelRatio, 'image/png', undefined);
  const w = Math.round(bounds.width * pixelRatio);
  const h = Math.round(bounds.height * pixelRatio);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, w, h);
  drawExportPattern(ctx, w, h, pattern, 40 * pixelRatio);

  await new Promise<void>((resolve) => {
    const img = new Image();
    img.onload = () => { ctx.drawImage(img, 0, 0); resolve(); };
    img.src = konvaDataUrl;
  });

  return canvas.toDataURL('image/png');
}

/**
 * What to crop to: what the canvas actually painted (strokes, labels and
 * waypoints included); the shapes' reserved sizes only if it painted nothing
 * measurable; the stored node positions as a last resort.
 */
function resolveBounds(stage: Konva.Stage, options: ExportImageOptions): DiagramBounds | null {
  return (
    measureStageContent(stage) ??
    (options.shapes && options.shapes.length > 0 ? calculateBoundsFromShapes(options.shapes) : null) ??
    (options.nodes ? calculateDiagramBounds(options.nodes) : null)
  );
}

export const ExportService = {
  // --- PREVIEW: returns data URL without downloading ---
  async getPreviewDataUrl(
    stage: Konva.Stage,
    options: ExportImageOptions,
  ): Promise<string> {
    const bounds = resolveBounds(stage, options);

    if (options.bgPattern && bounds) {
      return compositeWithPattern(stage, bounds, options.backgroundColor, options.bgPattern, 1);
    }

    const bgColor = options.transparent ? undefined : options.backgroundColor;
    if (bounds) {
      return exportWithTemporaryTransform(stage, bounds, 1, 'image/png', bgColor);
    }
    return stage.toDataURL({ pixelRatio: 1, mimeType: 'image/png' });
  },

  // --- JSON (legacy / VFS download) ---
  downloadJson: (
    flowObject: { nodes: unknown[]; edges: unknown[]; viewport?: unknown },
    id: string,
    name: string,
  ): void => {
    const exportData = { id, name, ...flowObject };
    const jsonString = JSON.stringify(exportData, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${name}.luml`;
    link.click();
    URL.revokeObjectURL(url);
  },

  // --- IMAGE (PNG / SVG via Konva stage) ---
  downloadImage: async (
    stage: Konva.Stage,
    options: ExportImageOptions,
  ): Promise<void> => {
    const pixelRatio = options.scale;

    const bounds = resolveBounds(stage, options);

    const bgColor = options.transparent ? undefined : options.backgroundColor;

    if (options.format === 'png') {
      let dataUrl: string;
      if (options.bgPattern && bounds) {
        dataUrl = await compositeWithPattern(stage, bounds, options.backgroundColor, options.bgPattern, pixelRatio);
      } else {
        dataUrl = bounds
          ? exportWithTemporaryTransform(stage, bounds, pixelRatio, 'image/png', bgColor)
          : stage.toDataURL({ pixelRatio, mimeType: 'image/png' });
      }

      if (window.electronAPI?.isElectron()) {
        const result = await window.electronAPI.saveImage(dataUrl, options.fileName, 'png');
        if (result.canceled) return;
      } else {
        const link = document.createElement('a');
        link.download = `${options.fileName}.png`;
        link.href = dataUrl;
        link.click();
      }
      return;
    }

    if (options.format === 'svg') {
      // The canvas replayed as vectors: the PNG's twin (ADR-0020).
      const svgContent = stageToSvg(stage, {
        transparent: options.transparent,
        backgroundColor: options.backgroundColor,
      });

      const blob = new Blob([svgContent], { type: 'image/svg+xml' });
      const svgDataUrl = URL.createObjectURL(blob);

      if (window.electronAPI?.isElectron()) {
        const result = await window.electronAPI.saveImage(svgDataUrl, options.fileName, 'svg');
        if (result.canceled) { URL.revokeObjectURL(svgDataUrl); return; }
      } else {
        const link = document.createElement('a');
        link.download = `${options.fileName}.svg`;
        link.href = svgDataUrl;
        link.click();
      }
      URL.revokeObjectURL(svgDataUrl);
    }
  },
};
