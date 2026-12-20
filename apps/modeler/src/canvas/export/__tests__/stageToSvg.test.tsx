import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createRef } from 'react';
import { render } from '@testing-library/react';
import { Stage, Layer, Rect, Circle, Text, Line } from 'react-konva';
import Konva from 'konva';
import { stageToSvg, measureStageContent } from '../stageToSvg';
import { renderShape, getShapeSize } from '../../ShapeRouter';
import PartitionShape from '../../shapes/PartitionShape';
import PackageShape from '../../shapes/PackageShape';
import type { ActivityPartitionViewModel, PackageViewModel } from '../../../adapters/view-models/node.view-model';
import { ALL_NODE_KINDS } from '../../../adapters/view-models/node-kind';
import { NODE_KIND_FIXTURES } from './nodeKindFixtures';

/**
 * jsdom has no canvas. Konva only needs a 2D context to *exist* (we replace the
 * one that draws), plus `measureText` for sizing text.
 */
const noop = () => undefined;
const fake2d = new Proxy({} as Record<string, unknown>, {
  get: (target, prop: string) => {
    if (prop === 'measureText') return (t: string) => ({ width: t.length * 7 });
    // Konva paints a 10×10 patch and reads it back to detect canvas "farbling".
    if (prop === 'getImageData') {
      return () => {
        const data = new Uint8ClampedArray(400);
        for (let i = 0; i < 100; i++) data.set([40, 40, 40, 255], i * 4);
        return { data };
      };
    }
    if (prop in target) return target[prop];
    return noop;
  },
  set: (target, prop: string, value) => { target[prop] = value; return true; },
});
const realGetContext = HTMLCanvasElement.prototype.getContext;
beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => fake2d) as unknown as typeof realGetContext;
  // The shapes read their colours from CSS variables, which jsdom does not have.
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({
    getPropertyValue: () => '#336699',
  } as unknown as CSSStyleDeclaration);
});
afterAll(() => {
  HTMLCanvasElement.prototype.getContext = realGetContext;
  vi.restoreAllMocks();
});

function mountStage(children: React.ReactNode): Konva.Stage {
  const ref = createRef<Konva.Stage>();
  render(
    <Stage ref={ref} width={800} height={600}>
      <Layer name="nodes">{children}</Layer>
      <Layer name="selection"><Rect x={0} y={0} width={9999} height={9999} fill="#ff00ff" /></Layer>
    </Stage>,
  );
  return ref.current as Konva.Stage;
}

const opts = { backgroundColor: '#ffffff', transparent: false, margin: 10 };

describe('stageToSvg — drawn from the canvas', () => {
  it('exports primitives with their fill, stroke and text', () => {
    const stage = mountStage(
      <>
        <Rect x={10} y={20} width={100} height={50} fill="#eeeeee" stroke="#111111" strokeWidth={2} />
        <Circle x={200} y={100} radius={20} fill="#00ff00" />
        <Line points={[0, 0, 50, 50]} stroke="#333333" strokeWidth={1} dash={[6, 4]} />
        <Text x={10} y={90} text="Hola" fontSize={14} fontFamily="Inter" fill="#222222" />
      </>,
    );
    const svg = stageToSvg(stage, opts);
    expect(svg).toContain('fill="#eeeeee"');
    expect(svg).toContain('stroke="#111111"');
    expect(svg).toContain('fill="#00ff00"');
    expect(svg).toContain('stroke-dasharray="6 4"');
    expect(svg).toContain('>Hola</text>');
  });

  it('leaves the editing layers out of the file', () => {
    const stage = mountStage(<Rect x={0} y={0} width={10} height={10} fill="#123456" />);
    const svg = stageToSvg(stage, opts);
    expect(svg).toContain('#123456');
    expect(svg).not.toContain('#ff00ff');
  });

  it('crops to what is painted, not to the stage', () => {
    const stage = mountStage(<Rect x={100} y={200} width={50} height={40} fill="#000" />);
    const box = measureStageContent(stage, 10)!;
    expect(box).toEqual({ x: 90, y: 190, width: 70, height: 60 });
    expect(stageToSvg(stage, opts)).toContain('viewBox="90 190 70 60"');
  });

  it('ignores the current pan and zoom', () => {
    const stage = mountStage(<Rect x={100} y={200} width={50} height={40} fill="#000" />);
    stage.position({ x: -500, y: 300 });
    stage.scale({ x: 2, y: 2 });
    const box = measureStageContent(stage, 0)!;
    expect(box).toEqual({ x: 100, y: 200, width: 50, height: 40 });
    // …and puts the view back as it found it.
    expect(stage.position()).toEqual({ x: -500, y: 300 });
    expect(stage.scale()).toEqual({ x: 2, y: 2 });
  });

  it('shows shapes the viewport culler hid, then hides them again', () => {
    const stage = mountStage(<Rect name="far" x={5} y={5} width={10} height={10} fill="#abcdef" visible={false} />);
    const rect = stage.findOne('.far')!;
    expect(stageToSvg(stage, opts)).toContain('#abcdef');
    expect(rect.visible()).toBe(false);
  });

  it('omits the background when transparent', () => {
    const stage = mountStage(<Rect x={0} y={0} width={10} height={10} fill="#000" />);
    expect(stageToSvg(stage, { ...opts, transparent: true })).not.toContain('#ffffff');
    expect(stageToSvg(stage, opts)).toContain('fill="#ffffff"');
  });

  it('writes a blank page for an empty diagram', () => {
    const stage = mountStage(null);
    expect(measureStageContent(stage)).toBeNull();
    expect(stageToSvg(stage, opts)).toContain('width="800"');
  });
});

describe('stageToSvg — every node kind the canvas can draw', () => {
  // The H0 measurement: the old hand-written exporter drew 9 of these and
  // painted a class box for the other 22. Here each one must come out as the
  // shape the canvas draws, with nothing the recording had to drop.
  const noArgs = {
    key: 'k', x: 0, y: 0,
  };

  // The package and the partition draw in their own layers, with their own
  // component, so they do not go through the router.
  const ownLayer = new Set(['package', 'activityPartition']);

  function draw(kind: (typeof ALL_NODE_KINDS)[number]): React.ReactNode {
    const vm = NODE_KIND_FIXTURES[kind];
    if (kind === 'package') return <PackageShape viewModel={vm as PackageViewModel} x={0} y={0} width={200} height={120} />;
    if (kind === 'activityPartition') return <PartitionShape viewModel={vm as ActivityPartitionViewModel} x={0} y={0} width={240} height={300} />;
    return renderShape(vm, noArgs);
  }

  it.each(ALL_NODE_KINDS)('%s', (kind) => {
    const vm = NODE_KIND_FIXTURES[kind];
    const stage = mountStage(draw(kind));
    const box = measureStageContent(stage, 0);
    expect(box, `${kind} painted nothing`).not.toBeNull();
    const svg = stageToSvg(stage, opts);
    expect(svg).toContain('<path');
    expect(svg).not.toContain('NaN');
    // The vector box stays near the size the canvas reserves for the kind.
    if (!ownLayer.has(kind)) {
      const size = getShapeSize(vm);
      expect(box!.width).toBeLessThanOrEqual(size.width + 80);
      expect(box!.height).toBeLessThanOrEqual(size.height + 80);
    }
  });
});

describe('stageToSvg — shapes Konva draws through its off-screen buffer', () => {
  it('keeps a translucent shape with fill and stroke as one group, not a bitmap', () => {
    const stage = mountStage(
      <Rect x={10} y={10} width={60} height={40} fill="#ff0000" stroke="#0000ff" strokeWidth={4} opacity={0.5} />,
    );
    const svg = stageToSvg(stage, opts);
    // Opacity belongs to the shape as a whole: one group around one path that has both paints.
    expect(svg).toMatch(/<g[^>]* opacity="0.5"[^>]*>\s*<path[^>]*fill="#ff0000"[^>]*stroke="#0000ff"/);
    expect(svg).not.toContain('<image');
    expect(measureStageContent(stage, 0)).toEqual({ x: 8, y: 8, width: 64, height: 44 });
  });

  it('applies a shadow once, to the whole shape', () => {
    const stage = mountStage(
      <Rect x={10} y={10} width={60} height={40} fill="#fff" stroke="#000" strokeWidth={2}
        shadowColor="rgba(0,0,0,0.5)" shadowBlur={6} shadowOffsetY={2} />,
    );
    const svg = stageToSvg(stage, opts);
    expect(svg.match(/filter="url\(#/g)).toHaveLength(1);
    expect(svg).toContain('feDropShadow');
  });

  it('gives the buffer\'s clip paths and shadows ids that cannot collide with the canvas\'', () => {
    const stage = mountStage(
      <>
        <Rect x={0} y={0} width={20} height={20} fill="#fff" shadowColor="rgba(0,0,0,.4)" shadowBlur={4} shadowOffsetX={1} />
        <Rect x={50} y={0} width={20} height={20} fill="#fff" stroke="#000" opacity={0.4}
          shadowColor="rgba(0,0,0,.4)" shadowBlur={4} shadowOffsetX={1} />
      </>,
    );
    const ids = [...stageToSvg(stage, opts).matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(1);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('stageToSvg — leaves Konva as it found it', () => {
  it('restores the canvas factory and touches no Konva internals', () => {
    const factory = Konva.Util.createCanvasElement;
    const useBuffer = (Konva.Shape.prototype as unknown as Record<string, unknown>)._useBufferCanvas;
    const stage = mountStage(<Rect x={0} y={0} width={10} height={10} fill="#000" opacity={0.5} stroke="#000" />);
    stageToSvg(stage, opts);
    measureStageContent(stage);
    expect(Konva.Util.createCanvasElement).toBe(factory);
    expect((Konva.Shape.prototype as unknown as Record<string, unknown>)._useBufferCanvas).toBe(useBuffer);
  });

  it('restores the factory even when the replay throws', () => {
    const factory = Konva.Util.createCanvasElement;
    const stage = mountStage(<Rect x={0} y={0} width={10} height={10} fill="#000" />);
    const layer = stage.getLayers().find((l) => l.name() === 'nodes')!;
    const original = layer.drawScene.bind(layer);
    layer.drawScene = () => { throw new Error('boom'); };
    expect(() => stageToSvg(stage, opts)).toThrow('boom');
    layer.drawScene = original;
    expect(Konva.Util.createCanvasElement).toBe(factory);
  });
});
