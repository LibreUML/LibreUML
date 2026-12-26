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
import { RecordingSurface, escapeXml, type Box } from './svgRecorder';
import { EDITOR_ONLY } from './editorOnly';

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
  body: string;
  defs: string;
  box: Box | null;
}

/**
 * Runs `fn` with the stage at identity pan/zoom and the culled shapes shown,
 * then puts everything back. All synchronous, so the browser never paints the
 * intermediate state.
 */
/**
 * Hides what is only for working with the diagram, such as the mark that goes
 * into an element, and returns how to bring it back.
 */
export function hideEditorMarks(stage: Stage): () => void {
  const marks = (stage.find?.(`.${EDITOR_ONLY}`) ?? []).filter((n) => n.visible());
  for (const mark of marks) mark.hide();
  return () => { for (const mark of marks) mark.show(); };
}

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
  const restoreMarks = hideEditorMarks(stage);
  try {
    stage.position({ x: 0, y: 0 });
    stage.scale({ x: 1, y: 1 });
    return fn();
  } finally {
    restoreMarks();
    for (const node of culled) node.hide();
    stage.position(savedPos);
    stage.scale(savedScale);
    stage.batchDraw();
  }
}

/**
 * A Konva layer whose canvas is a `RecordingSurface`. Konva builds canvases
 * through `Util.createCanvasElement`, the hook its non-browser builds replace;
 * it is swapped only while the layer is constructed. The layer's own native
 * element — public through `getNativeCanvasElement` — is the surface to read.
 */
function recordingLayer(idPrefix: string): { layer: Layer; surface: RecordingSurface } {
  const util = Konva.Util;
  const original = util.createCanvasElement;
  util.createCanvasElement = () => new RecordingSurface(idPrefix) as unknown as HTMLCanvasElement;
  let layer: Layer;
  try {
    layer = new Konva.Layer();
  } finally {
    util.createCanvasElement = original;
  }
  layer.getCanvas().setPixelRatio(1);
  return { layer, surface: layer.getNativeCanvasElement() as unknown as RecordingSurface };
}

function record(stage: Stage): Recording {
  const layers = stage
    .getLayers()
    .filter((l) => EXPORT_LAYER_NAMES.includes(l.name()));

  return withExportView(stage, layers, () => {
    // The main canvas, and the buffer Konva uses for translucent or shadowed
    // shapes: both are recordings, so nothing is ever rasterised.
    const main = recordingLayer('');
    const buffer = recordingLayer('b_');
    try {
      for (const layer of layers) {
        layer.drawScene(main.layer.getCanvas(), undefined, buffer.layer.getCanvas());
      }
      // Read before destroying: releasing a canvas resizes it, which blanks it.
      const recorder = main.surface.recorder;
      return { body: recorder.toBody(), defs: recorder.toDefs(), box: recorder.contentBox };
    } finally {
      main.layer.destroy();
      buffer.layer.destroy();
    }
  });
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
  const { body, defs, box } = record(stage);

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
    defs,
    bg,
    body,
    '</svg>',
  ]
    .filter(Boolean)
    .join('\n');
}
