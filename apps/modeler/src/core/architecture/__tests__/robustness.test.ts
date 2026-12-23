/**
 * Two promises about the whole repository, checked over every element rather than
 * a chosen one: no removal leaves a reference to something that is not there, and
 * a damaged file is reported and drawn, never a crash or a loop.
 */
import { describe, expect, it } from 'vitest';
import { impactOf } from '../impact';
import { notationProblems } from '../notation';
import { project } from '../projection';
import { removeElement, removeRelation } from '../repository';
import { architectureReport } from '../report';
import type { ReportStrings } from '../report';
import { repositoryTree } from '../usage';
import { validateModel } from '../validate';
import { C4_VIEWPOINT } from '../viewpoints';
import type { ArchitectureModel } from '../types';
import { libreuml, expenses } from './acceptanceModels';
import en from '../../../i18n/locales/en.json';

/** Every id one part of the repository uses to point at another. */
function dangling(m: ArchitectureModel): string[] {
  const missing: string[] = [];
  const check = (from: string, id: string | undefined) => {
    if (id !== undefined && !m.elements[id]) missing.push(`${from} -> ${id}`);
  };
  for (const e of Object.values(m.elements)) {
    check(`${e.id}.parentId`, e.parentId);
    check(`${e.id}.instanceOf`, e.instanceOf);
  }
  for (const r of Object.values(m.relations)) {
    check(`${r.id}.sourceId`, r.sourceId);
    check(`${r.id}.targetId`, r.targetId);
  }
  for (const s of Object.values(m.scenarios ?? {})) {
    for (const step of s.steps) {
      check(`${step.id}.sourceId`, step.sourceId);
      check(`${step.id}.targetId`, step.targetId);
    }
  }
  return missing;
}

describe.each([expenses(), libreuml()])('removals in $name', ({ model }) => {
  it('leave nothing pointing at what is gone, whatever is removed', () => {
    for (const id of Object.keys(model.elements)) {
      const out = removeElement(model, id);
      expect(out.ok, id).toBe(true);
      if (out.ok) expect(dangling(out.model), id).toEqual([]);
    }
    for (const id of Object.keys(model.relations)) {
      const out = removeRelation(model, id);
      expect(out.ok && dangling(out.model), id).toEqual([]);
    }
  });

  it('leave nothing behind when everything is removed, one by one', () => {
    let left = model;
    for (const id of Object.keys(model.elements)) {
      if (!left.elements[id]) continue;
      const out = removeElement(left, id);
      if (out.ok) left = out.model;
      expect(dangling(left), id).toEqual([]);
    }
    expect(Object.keys(left.elements)).toEqual([]);
    expect(Object.keys(left.relations)).toEqual([]);
  });
});

describe('a damaged repository', () => {
  const at = (id: string, type: string, extra: object = {}) => ({ id, viewpoint: 'C4', type, name: id, ...extra });
  const hostile: ArchitectureModel = {
    elements: Object.fromEntries([
      // A ring of parents, and an element that is its own.
      at('a', 'SYSTEM', { parentId: 'b' }),
      at('b', 'CONTAINER', { parentId: 'a' }),
      at('self', 'COMPONENT', { parentId: 'self' }),
      at('env', 'ENVIRONMENT'),
      at('n1', 'DEPLOYMENT_NODE', { parentId: 'n2' }),
      at('n2', 'DEPLOYMENT_NODE', { parentId: 'n1' }),
      at('node', 'DEPLOYMENT_NODE', { parentId: 'env' }),
      // Copies of nothing and of themselves.
      at('lost', 'INSTANCE', { parentId: 'node', instanceOf: 'gone' }),
      at('mirror', 'INSTANCE', { parentId: 'node', instanceOf: 'mirror' }),
    ].map((e) => [e.id, e])),
    relations: {
      r: { id: 'r', viewpoint: 'C4', type: 'USES', sourceId: 'a', targetId: 'gone', label: 'x' },
      loop: { id: 'loop', viewpoint: 'C4', type: 'USES', sourceId: 'a', targetId: 'b', label: 'x' },
    },
    scenarios: {
      s: {
        id: 's', viewpoint: 'C4', name: 's',
        steps: [
          { id: 'one', sourceId: 'a', targetId: 'b', label: 'x' },
          { id: 'one', sourceId: 'gone', targetId: 'b', label: 'x' },
        ],
      },
    },
  };

  it('is reported', () => {
    const codes = validateModel(hostile).map((p) => p.code);
    expect(codes).toEqual(expect.arrayContaining(['INSTANCE_TARGET_MISSING', 'STEP_ID_DUPLICATE', 'STEP_ENDPOINT_MISSING']));
    expect(validateModel(hostile).filter((p) => p.severity === 'error').map((p) => p.subjectId))
      .toEqual(expect.arrayContaining(['a', 'r', 's', 'lost']));
    notationProblems(hostile);
  });

  it('is still drawn, listed, written down and cleaned up, without looping', () => {
    const ids = Object.keys(hostile.elements);
    for (const level of Object.keys(C4_VIEWPOINT.levels)) {
      for (const scope of [null, ...ids]) project(hostile, 'C4', level, scope, undefined, { pinned: ids, scenarioId: 's' });
    }
    expect(repositoryTree(hostile).length).toBeGreaterThan(0);
    const diagrams = Object.keys(C4_VIEWPOINT.levels).map((level) => ({
      id: level, name: level, viewpoint: 'C4', level, scopeId: 'env', elementIds: ids,
    }));
    architectureReport({ projectName: 'P', model: hostile, diagrams, strings: en.architecture.report as ReportStrings });
    for (const id of ids) {
      impactOf(hostile, id);
      expect(removeElement(hostile, id).ok, id).toBe(true);
    }
  });
});
