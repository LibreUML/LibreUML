import { describe, expect, it } from 'vitest';
import {
  addElement, addRelation, addScenario, addStep, instancesLostBy, moveElement, relationsLostBy,
  removeElement, updateElement,
} from '../index';
import { canRelate } from '../queries';
import { getViewpoint } from '../viewpoints';
import { project } from '../projection';
import { planViewSync } from '../viewSync';
import { validateModel } from '../validate';
import { notationProblems } from '../notation';
import { impactOf } from '../impact';
import { stepsLostBy } from '../scenarios';
import { levelsOpenedBy, creatableTypes, parentForNew } from '../placement';
import { nestedBoxes, FRAME_LABEL, FRAME_PAD, NODE_SIZE } from '../nesting';
import type { Box } from '../nesting';
import { mermaidOf } from '../report';
import type { ReportStrings } from '../report';
import type { ArchitectureModel } from '../types';
import { deployedModel, must, expensesModel } from './fixtures';

const view = (model: ArchitectureModel, options = {}) => {
  const result = project(model, 'C4', 'DEPLOYMENT', 'prod', undefined, options);
  if (!result.ok) throw new Error(result.reason);
  return result.projection;
};
const lines = (model: ArchitectureModel) =>
  view(model).relations.map((r) => `${r.sourceId}>${r.targetId}:${r.labels.join('+')}:${r.key.split(':')[0]}`);
const codes = (model: ArchitectureModel, subject: string) =>
  validateModel(model).filter((p) => p.subjectId === subject).map((p) => p.code);
const instance = (model: ArchitectureModel, id: string, parentId: string, instanceOf: string) =>
  must(addElement(model, { id, viewpoint: 'C4', type: 'INSTANCE', name: '', parentId, instanceOf })).model;

describe('deployment repository', () => {
  const add = (input: object) => addElement(deployedModel(), { id: 'x', viewpoint: 'C4', name: 'x', type: 'INSTANCE', ...input } as never);
  const codeOf = (result: { ok: boolean; error?: { code: string } }) => (result.ok ? 'ok' : result.error!.code);

  it('makes a copy of a container or a system, and names it after it', () => {
    expect(deployedModel().elements['i-app'].name).toBe('App móvil');
    expect(add({ parentId: 'phone', instanceOf: 'notif' }).ok).toBe(true);
  });

  it.each([
    ['nothing', { parentId: 'phone' }],
    ['something gone', { parentId: 'phone', instanceOf: 'ghost' }],
    ['a person', { parentId: 'phone', instanceOf: 'user' }],
    ['a component', { parentId: 'phone', instanceOf: 'ui' }],
    ['a node that copies', { parentId: 'prod', type: 'DEPLOYMENT_NODE', instanceOf: 'app' }],
  ])('refuses a copy of %s', (_name, input) => {
    expect(codeOf(add(input))).toBe('INSTANCE_TARGET_INVALID');
  });

  it('keeps a copy inside a deployment node', () => {
    expect(codeOf(add({ parentId: 'prod', instanceOf: 'app' }))).toBe('PARENT_TYPE_NOT_ALLOWED');
    expect(moveElement(deployedModel(), 'i-app', 'server').ok).toBe(true);
    expect(moveElement(deployedModel(), 'server', 'phone').ok).toBe(true);
    expect(codeOf(moveElement(deployedModel(), 'cloud', 'server'))).toBe('PARENT_CYCLE');
  });

  it('counts replicas only on a node, as a whole number of at least one', () => {
    for (const replicas of [0, -1, 1.5]) {
      expect(codeOf(updateElement(deployedModel(), 'server', { replicas }))).toBe('REPLICAS_INVALID');
    }
    expect(codeOf(updateElement(deployedModel(), 'balancer', { replicas: 2 }))).toBe('REPLICAS_INVALID');
    expect(codeOf(add({ parentId: 'prod', type: 'INFRA_NODE', replicas: 2 }))).toBe('REPLICAS_INVALID');
    expect(must(updateElement(deployedModel(), 'server', { replicas: undefined })).model.elements.server.replicas).toBeUndefined();
  });

  it('renames the copies with their original', () => {
    const renamed = must(updateElement(deployedModel(), 'app', { name: 'Móvil' })).model;
    expect(renamed.elements['i-app'].name).toBe('Móvil');
    expect(renamed.elements['i-db'].name).toBe('Base local');
  });

  it('removes the copies of what goes, with their lines, wherever they run', () => {
    const out = must(removeElement(deployedModel(), 'sync'));
    expect(out.removedElementIds.sort()).toEqual(['i-sync', 'sync']);
    expect(out.removedRelationIds.sort()).toEqual(['r7', 'r8']);
    expect(relationsLostBy(deployedModel(), 'sync').map((r) => r.id).sort()).toEqual(['r7', 'r8']);
    expect(instancesLostBy(deployedModel(), 'sync')).toEqual({ count: 1, environments: ['Producción'] });
  });

  it('removes the copies of every part of a system, and leaves no reference behind', () => {
    const out = must(removeElement(deployedModel(), 'expenses'));
    expect(out.removedElementIds).toEqual(expect.arrayContaining(['i-app', 'i-db', 'i-sync', 'ui']));
    const left = out.model.elements;
    for (const e of Object.values(left)) {
      expect(e.parentId === undefined || !!left[e.parentId]).toBe(true);
      expect(e.instanceOf === undefined || !!left[e.instanceOf]).toBe(true);
    }
    expect(instancesLostBy(deployedModel(), 'expenses').count).toBe(3);
  });

  it('counts no copy twice when the environment itself goes', () => {
    expect(instancesLostBy(deployedModel(), 'prod')).toEqual({ count: 0, environments: [] });
    expect(must(removeElement(deployedModel(), 'prod')).model.elements.app).toBeDefined();
  });

  it('counts the steps of a copy with its original', () => {
    let m = must(addScenario(deployedModel(), { id: 's', viewpoint: 'C4', name: 'S' })).model;
    m = must(addStep(m, 's', { id: 'st', sourceId: 'balancer', targetId: 'i-sync', label: 'x' })).model;
    expect(stepsLostBy(m, 'sync')).toBe(1);
  });

  it('terminates on copies that name each other', () => {
    const m = deployedModel();
    m.elements['i-app'] = { ...m.elements['i-app'], instanceOf: 'i-db' };
    m.elements['i-db'] = { ...m.elements['i-db'], instanceOf: 'i-app' };
    expect(must(removeElement(m, 'i-app')).removedElementIds.sort()).toEqual(['i-app', 'i-db']);
  });
});

describe('deployment rules', () => {
  const c4 = getViewpoint('C4')!;
  const can = (a: string, b: string) => {
    const m = deployedModel();
    return canRelate(c4, 'USES', m.elements[a], m.elements[b]);
  };

  it('relates infrastructure by hand, not copies to each other nor software to servers', () => {
    expect(can('balancer', 'i-sync')).toBe(true);
    expect(can('i-app', 'balancer')).toBe(true);
    expect(can('i-app', 'i-sync')).toBe(false);
    expect(can('app', 'balancer')).toBe(false);
    expect(can('server', 'db')).toBe(false);
    expect(can('app', 'db')).toBe(true);
  });

  it('is reached by changing what a copy is of', () => {
    expect(impactOf(deployedModel(), 'sync').affected.map((e) => e.element.id)).toContain('balancer');
  });

  it('offers nodes to draw, never a copy, and opens an environment', () => {
    expect(creatableTypes('C4', 'DEPLOYMENT')).toEqual(['DEPLOYMENT_NODE', 'INFRA_NODE']);
    expect(parentForNew('C4', 'DEPLOYMENT', 'prod', 'DEPLOYMENT_NODE')).toBe('prod');
    expect(parentForNew('C4', 'DEPLOYMENT', 'prod', 'INSTANCE')).toBeUndefined();
    expect(levelsOpenedBy('C4', { type: 'ENVIRONMENT' })).toEqual(['DEPLOYMENT']);
    for (const level of ['CONTEXT', 'DYNAMIC']) expect(creatableTypes('C4', level)).not.toContain('DEPLOYMENT_NODE');
  });

  it('keeps the sample deployment free of errors and of noise about its wiring', () => {
    expect(validateModel(deployedModel()).filter((p) => p.severity === 'error')).toEqual([]);
    expect(codes(deployedModel(), 'r8')).toEqual([]);
    const notation = notationProblems(deployedModel());
    expect(notation.filter((p) => ['prod', 'phone', 'i-app'].includes(p.subjectId))).toEqual([]);
    // Wiring between running things still says how it talks.
    expect(notation.filter((p) => p.subjectId === 'r8').map((p) => p.code)).toEqual(['RELATION_TECHNOLOGY_MISSING']);
  });

  it('does not ask for infrastructure wiring to be refined part by part', () => {
    const m = must(addRelation(deployedModel(), { id: 'n', viewpoint: 'C4', type: 'USES', sourceId: 'balancer', targetId: 'phone', label: 'Vigila' })).model;
    expect(codes(m, 'n')).toEqual([]);
  });

  it('reports a copy of nothing, without failing on it', () => {
    const m = deployedModel();
    m.elements['i-app'] = { ...m.elements['i-app'], instanceOf: 'ghost' };
    expect(codes(m, 'i-app')).toContain('INSTANCE_TARGET_MISSING');
    expect(view(m).members.map((e) => e.id)).toContain('i-app');
  });

  it('warns of a system running beside its own part, in that environment only', () => {
    expect(codes(instance(deployedModel(), 'whole', 'phone', 'expenses'), 'i-app')).toContain('INSTANCE_LINEAGE');
    let other = must(addElement(deployedModel(), { id: 'qa', viewpoint: 'C4', type: 'ENVIRONMENT', name: 'QA' })).model;
    other = must(addElement(other, { id: 'qa-node', viewpoint: 'C4', type: 'DEPLOYMENT_NODE', name: 'n', parentId: 'qa' })).model;
    expect(codes(instance(other, 'whole', 'qa-node', 'expenses'), 'i-app')).not.toContain('INSTANCE_LINEAGE');
  });

  it('warns of an empty node and a damaged replica count', () => {
    const m = must(removeElement(deployedModel(), 'i-sync')).model;
    expect(codes(m, 'server')).toContain('NODE_EMPTY');
    expect(codes(m, 'cloud')).not.toContain('NODE_EMPTY');
    m.elements.server = { ...m.elements.server, replicas: -3 };
    expect(codes(m, 'server')).toContain('REPLICAS_INVALID');
  });
});

describe('deployment projection', () => {
  it('shows everything in the environment, holders before what they hold', () => {
    const p = view(deployedModel());
    expect(p.nested).toBe(true);
    expect(p.members.map((e) => e.id)).toEqual(['cloud', 'balancer', 'server', 'i-sync', 'phone', 'i-app', 'i-db']);
    expect(p.neighbours).toEqual([]);
  });

  it('joins copies the way their originals are joined, and keeps hand-drawn wiring', () => {
    expect(lines(deployedModel()).sort()).toEqual([
      'balancer>i-sync:Reparte peticiones:rel',
      'i-app>i-db:Guarda+Lee y escribe:agg',
      'i-app>i-sync:Envía cambios:agg',
    ]);
  });

  it('joins every copy on one side with every copy on the other', () => {
    const m = instance(instance(deployedModel(), 'i-sync2', 'cloud', 'sync'), 'i-app2', 'cloud', 'app');
    expect(lines(m).filter((l) => l.includes('Envía'))).toHaveLength(4);
  });

  it('lets a part speak through the copy of the whole that runs', () => {
    const m = must(addRelation(deployedModel(), { id: 'deep', viewpoint: 'C4', type: 'USES', sourceId: 'ledger', targetId: 'sync', label: 'Publica saldo' })).model;
    expect(lines(m)).toContain('i-app>i-sync:Envía cambios+Publica saldo:agg');
  });

  it('draws nothing within one running thing', () => {
    // ui -> ledger are both inside the app.
    expect(lines(deployedModel()).some((l) => l.includes('Pide el balance'))).toBe(false);
  });

  it('draws nothing between a running whole and its own running part', () => {
    const m = instance(deployedModel(), 'whole', 'cloud', 'expenses');
    expect(lines(m).some((l) => l.includes('whole'))).toBe(false);
  });

  it('takes a hidden holder off with its contents and their lines', () => {
    const p = view(deployedModel(), { hidden: ['cloud'] });
    expect(p.members.map((e) => e.id)).toEqual(['phone', 'i-app', 'i-db']);
    expect(p.relations.map((r) => r.key)).toEqual(['agg:i-app>i-db']);
  });

  it('leaves the logical levels as they were', () => {
    const deployed = must(removeElement(deployedModel(), 'sync')).model;
    for (const [level, scope] of [['CONTEXT', null], ['CONTAINER', 'expenses'], ['COMPONENT', 'app']] as const) {
      expect(project(deployed, 'C4', level, scope)).toEqual(project(expensesModel(), 'C4', level, scope));
    }
  });

  it('stays fast on a large model', () => {
    const m = deployedModel();
    const put = (id: string, type: string, parentId: string, extra: object = {}) => {
      m.elements[id] = { id, viewpoint: 'C4', type, name: id, parentId, ...extra };
    };
    for (let i = 0; i < 60; i++) put(`k${i}`, 'CONTAINER', 'expenses');
    for (let i = 0; i < 200; i++) put(`p${i}`, 'COMPONENT', `k${i % 60}`);
    for (let i = 0; i < 30; i++) put(`d${i}`, 'DEPLOYMENT_NODE', i < 5 ? 'prod' : `d${i % 5}`);
    for (let i = 0; i < 200; i++) put(`n${i}`, 'INSTANCE', `d${i % 30}`, { instanceOf: `k${i % 60}` });
    for (let i = 0; i < 1000; i++) {
      m.relations[`q${i}`] = { id: `q${i}`, viewpoint: 'C4', type: 'USES', sourceId: `p${i % 200}`, targetId: `p${(i * 7 + 1) % 200}`, label: 'x' };
    }
    expect(Object.keys(m.elements).length).toBeGreaterThanOrEqual(500);
    const times = [1, 2, 3, 4, 5].map(() => { const t = performance.now(); view(m); return performance.now() - t; });
    expect(Math.min(...times)).toBeLessThan(50);
  });
});

describe('nested layout', () => {
  type Placed = { elementId: string; x: number; y: number };
  const inside = (inner: Box, outer: Box) =>
    inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
  const apart = (a: Box, b: Box) =>
    a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
  const tidy = (model: ArchitectureModel, placed: Placed[]) => {
    const boxes = nestedBoxes(placed.map((p) => ({ id: p.elementId, parentId: model.elements[p.elementId].parentId, x: p.x, y: p.y })));
    for (const a of placed) {
      const holder = model.elements[a.elementId].parentId!;
      if (boxes.has(holder)) expect(inside(boxes.get(a.elementId)!, boxes.get(holder)!)).toBe(true);
      for (const b of placed) {
        if (a !== b && model.elements[b.elementId].parentId === holder) {
          expect(apart(boxes.get(a.elementId)!, boxes.get(b.elementId)!), `${a.elementId}/${b.elementId}`).toBe(true);
        }
      }
    }
  };

  it('puts a holder around what it holds, however deep', () => {
    const boxes = nestedBoxes([
      { id: 'a', x: 999, y: 999 },
      { id: 'b', parentId: 'a', x: 999, y: 999 },
      { id: 'c', parentId: 'b', x: 100, y: 100 },
    ]);
    const b = { x: 100 - FRAME_PAD, y: 100 - FRAME_PAD, width: NODE_SIZE.width + 2 * FRAME_PAD, height: NODE_SIZE.height + FRAME_PAD + FRAME_LABEL };
    expect(boxes.get('b')).toEqual(b);
    expect(boxes.get('a')!.x).toBe(b.x - FRAME_PAD);
    expect(boxes.get('a')!.height).toBe(b.height + FRAME_PAD + FRAME_LABEL);
  });

  it('cuts a loop of holders', () => {
    expect(nestedBoxes([{ id: 'a', parentId: 'b', x: 0, y: 0 }, { id: 'b', parentId: 'a', x: 0, y: 0 }]).size).toBe(2);
  });

  it('arranges a new diagram with everything inside its holder and nothing on top of its siblings', () => {
    const m = deployedModel();
    const plan = planViewSync(view(m), []);
    expect(plan.add).toHaveLength(7);
    tidy(m, plan.add);
    // Once placed, nothing moves and nothing is added.
    expect(planViewSync(view(m), plan.add, view(m).relations.map((r) => r.key))).toEqual({ add: [], removeElementIds: [], addEdgeKeys: [], removeEdgeKeys: [] });
  });

  it('puts a newcomer beside what its holder already has, wherever the user left it', () => {
    const before = deployedModel();
    const moved = planViewSync(view(before), []).add.map((n) => ({ ...n, x: n.x + 500, y: n.y + 300 }));
    const after = instance(before, 'i-new', 'phone', 'sync');
    const plan = planViewSync(view(after), moved);
    expect(plan.add.map((n) => n.elementId)).toEqual(['i-new']);
    const phone = ['phone', 'i-app', 'i-db', 'i-new'];
    tidy(after, [...moved, ...plan.add].filter((n) => phone.includes(n.elementId)));
    expect(plan.add[0].x).toBeGreaterThan(Math.max(...moved.filter((n) => phone.includes(n.elementId)).map((n) => n.x)));
  });

  it('gives an empty node its own place for what arrives later', () => {
    const before = must(removeElement(deployedModel(), 'i-sync')).model;
    const placed = planViewSync(view(before), []).add;
    const server = placed.find((n) => n.elementId === 'server')!;
    const after = instance(before, 'i-new', 'server', 'sync');
    expect(planViewSync(view(after), placed).add).toEqual([{ elementId: 'i-new', x: server.x + FRAME_PAD, y: server.y + FRAME_PAD }]);
  });
});

describe('deployment report', () => {
  const strings = { types: { CONTAINER: 'Contenedor', DEPLOYMENT_NODE: 'Nodo', INFRA_NODE: 'Infraestructura' }, lifecycle: {}, external: 'externo' } as unknown as ReportStrings;

  it('draws nodes inside nodes, copies as what they are, and replicas', () => {
    const chart = mermaidOf(deployedModel(), { id: 'd', name: 'Prod', viewpoint: 'C4', level: 'DEPLOYMENT', scopeId: 'prod', elementIds: [] }, strings)!;
    expect(chart).toContain('  subgraph scope["Producción"]\n    subgraph n0["Nube<br/>[Nodo: AWS]"]');
    expect(chart).toMatch(/subgraph n2\["Servidor<br\/>\[Nodo: Linux\] ×2"\]\n {8}n3\["Sincronizador<br\/>\[Contenedor: Java\]"\]/);
    expect(chart.match(/subgraph/g)).toHaveLength(4);
    expect(chart.match(/\bend\b/g)).toHaveLength(4);
    expect(chart).toContain('-->|"Envía cambios"|');
  });
});
