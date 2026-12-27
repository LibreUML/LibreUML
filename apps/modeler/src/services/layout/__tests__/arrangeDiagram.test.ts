import { describe, expect, it } from 'vitest';
import type { SemanticModel } from '../../../core/domain/vfs/vfs.types';
import { emptyModel } from '../../../store/emptyModel';
import { DEFAULT_PARTITION_WIDTH } from '../../../canvas/engine/partitionLayout';
import { arrangeDiagram } from '../arrangeDiagram';
import { loadDagre } from '../loadDagre';

const dagre = await loadDagre();

function activity(nodes: Record<string, object>, flows: [string, string][], lanes: string[] = []): SemanticModel {
  const model = emptyModel('m');
  for (const [id, fields] of Object.entries(nodes)) model.activityNodes[id] = { id, kind: 'ACTIVITY_NODE', activityType: 'ACTION', activityId: 'a', name: id, ...fields };
  model.activityPartitions = Object.fromEntries(lanes.map((id, index) => [id, { id, kind: 'ACTIVITY_PARTITION', name: id, activityId: 'a', index }]));
  flows.forEach(([sourceId, targetId], i) => { model.relations[`f${i}`] = { id: `f${i}`, kind: 'CONTROL_FLOW', sourceId, targetId }; });
  return model;
}
const arrange = (model: SemanticModel) => {
  const { nodes } = arrangeDiagram(dagre, model, {
    type: 'ACTIVITY_DIAGRAM', notes: [], elementIds: [...Object.keys(model.activityPartitions ?? {}), ...Object.keys(model.activityNodes)],
  }, (() => { let n = 0; return () => `v${n++}`; })());
  return Object.fromEntries(nodes.map((n) => [n.elementId, n]));
};

describe('lanes', () => {
  it('puts what comes after below, and only what is level side by side', () => {
    const lane = { partitionId: 'l' };
    const at = arrange(activity({ one: lane, two: lane, three: lane }, [['one', 'two'], ['two', 'three']], ['l']));
    expect(at.l.width).toBe(DEFAULT_PARTITION_WIDTH);
    expect([at.two.y > at.one.y, at.three.y > at.two.y]).toEqual([true, true]);
    expect([at.one.x, at.two.x]).toEqual([at.three.x, at.three.x]);

    const wide = arrange(activity({ one: lane, two: lane, three: lane }, [['one', 'two'], ['one', 'three']], ['l']));
    expect(wide.two.y).toBe(wide.three.y);
    expect(wide.l.width).toBeGreaterThan(DEFAULT_PARTITION_WIDTH);
  });

  it('follows the order of the lanes, each beginning where the last ends', () => {
    const at = arrange(activity({ one: { partitionId: 'l' }, two: { partitionId: 'k' }, free: {} }, [['one', 'two']], ['k', 'l']));
    expect([at.k.x, at.l.x]).toEqual([0, at.k.width]);
    expect(at.free.parentPackageId).toBeUndefined();
    expect(at.free.x).toBeGreaterThan(at.l.x + at.l.width!);
  });
});

it('leaves room for the pins between two actions that are level', () => {
  const pin = (activityType: string, ownerActionId: string) => ({ activityType, ownerActionId, name: 'a rather long name' });
  const at = arrange(activity({ start: {}, left: {}, right: {}, out: pin('OUTPUT_PIN', 'left'), in: pin('INPUT_PIN', 'right') }, [['start', 'left'], ['start', 'right']]));
  const [first, second] = at.left.x < at.right.x ? [at.left, at.right] : [at.right, at.left];
  expect(second.y).toBe(first.y);
  const [near, far] = [at.out, at.in].sort((a, b) => a.x - b.x);
  // From one box to the other: a pin with its caption fits on each side.
  if (first === at.left) expect(far.x - near.x).toBeGreaterThanOrEqual(90);
  else expect(second.x - first.x).toBeGreaterThan(200);
});
