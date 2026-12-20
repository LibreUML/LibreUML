/**
 * stageToSvg.ts — vector export taken from the Konva scene itself (ADR-0020).
 *
 * The canvas is the single place that knows how every node and edge looks, so
 * the export asks the canvas: it replays the export layers through an
 * `SvgRecordingContext` instead of a pixel context. What lands in the SVG is
 * what the PNG shows, for every diagram type, with no per-shape SVG code.
 *
 * Layers that exist only to help the user edit — the grid, selection, the
 * connection handles — are not exported. Shapes the viewport culler has hidden
 * are shown for the replay, exactly as the PNG export does.
 */

import Konva from 'konva';
import type { Stage } from 'konva/lib/Stage';
import type { Layer } from 'konva/lib/Layer';
import { SvgRecordingContext, escapeXml, type Box } from './svgRecorder';

/** Layers that carry diagram content, bottom to top. Everything else is editing chrome. */
export const EXPORT_LAYER_NAMES: readonly string[] = [
  'partitions',
  'packages',
  'edges',
  'nodes',
  'edge-labels',
];

export const EXPORT_MARGIN = 50;

export interface StageSvgOptions {
  backgroundColor: string;
  transparent: boolean;
  margin?: number;
}

interface Recording {
  recorder: SvgRecordingContext;
  box: Box | null;
}

/**
 * Runs `fn` with the stage at identity pan/zoom and the culled shapes shown,
 * then puts everything back. All synchronous, so the browser never paints the
 * intermediate state.
 */
function withExportView<T>(stage: Stage, layers: Layer[], fn: () => T): T {
  const savedPos = stage.position();
  const savedScale = stage.scale();
  const culled: Array<{ hide(): unknown; show(): unknown }> = [];
  for (const layer of layers) {
    for (const child of layer.children ?? []) {
      if (!child.visible()) {
        culled.push(child);
        child.show();
      }
    }
  }
  try {
    stage.position({ x: 0, y: 0 });
    stage.scale({ x: 1, y: 1 });
    return fn();
  } finally {
    for (const node of culled) node.hide();
    stage.position(savedPos);
    stage.scale(savedScale);
    stage.batchDraw();
  }
}

/**
 * Konva paints a shape that has both fill and stroke and is translucent (or
 * shadowed) into an off-screen buffer and blits it, which would reach the
 * recording as a bitmap. The recorder already merges fill and stroke into one
 * element, so the buffer is switched off for the replay.
 */
function withoutBufferCanvas<T>(fn: () => T): T {
  const proto = Konva.Shape.prototype as unknown as { _useBufferCanvas: () => boolean };
  const original = proto._useBufferCanvas;
  proto._useBufferCanvas = () => false;
  try {
    return fn();
  } finally {
    proto._useBufferCanvas = original;
  }
}

function record(stage: Stage): Recording {
  const layers = stage
    .getLayers()
    .filter((l) => EXPORT_LAYER_NAMES.includes(l.name()));

  return withExportView(stage, layers, () =>
    withoutBufferCanvas(() => {
      // A scratch layer lends us a Konva canvas whose context we can swap.
      const scratch = new Konva.Layer();
      const canvas = scratch.getCanvas();
      canvas.setPixelRatio(1);
      const recorder = new SvgRecordingContext();
      (canvas.getContext() as unknown as { _context: unknown })._context = recorder;
      try {
        for (const layer of layers) layer.drawScene(canvas);
      } finally {
        scratch.destroy();
      }
      return { recorder, box: recorder.contentBox };
    }),
  );
}

/**
 * Bounds of what is actually painted, plus a margin, in diagram coordinates.
 * Null when the diagram is empty. Measures strokes, labels and waypoints the
 * view model knows nothing about — the PNG export crops with this too.
 */
export function measureStageContent(stage: Stage, margin = EXPORT_MARGIN): Box | null {
  const { box } = record(stage);
  if (!box) return null;
  return {
    x: box.x - margin,
    y: box.y - margin,
    width: box.width + margin * 2,
    height: box.height + margin * 2,
  };
}

/** A self-contained SVG of the diagram as the canvas draws it. */
export function stageToSvg(stage: Stage, options: StageSvgOptions): string {
  const margin = options.margin ?? EXPORT_MARGIN;
  const { recorder, box } = record(stage);

  if (!box) {
    const fill = options.transparent ? 'none' : escapeXml(options.backgroundColor);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="${fill}"/></svg>`;
  }

  const x = Math.floor(box.x - margin);
  const y = Math.floor(box.y - margin);
  const width = Math.ceil(box.width + margin * 2);
  const height = Math.ceil(box.height + margin * 2);
  const bg = options.transparent
    ? ''
    : `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${escapeXml(options.backgroundColor)}"/>`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${width} ${height}" width="${width}" height="${height}">`,
    recorder.toDefs(),
    bg,
    recorder.toBody(),
    '</svg>',
  ]
    .filter(Boolean)
    .join('\n');
}
