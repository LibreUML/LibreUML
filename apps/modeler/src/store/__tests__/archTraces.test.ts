/** Traces from architecture elements, and what happens when their target goes. */
import { beforeEach, describe, expect, it } from 'vitest';
import { clearArchTraces, danglingTraces, traceTargets } from '../archTraceOps';
import { useModelStore } from '../model.store';
import { useVFSStore } from '../project-vfs.store';
import { standaloneModelOps } from '../standaloneModelOps';
import { undoManager } from '../../core/undo/instance';
import type { SemanticModel, VFSFile } from '../../core/domain/vfs/vfs.types';

const model = () =>
  ({
    useCases: { u: { id: 'u', name: 'Save money' } },
    classes: { c: { id: 'c', name: 'Ledger' }, blank: { id: 'blank', name: ' ' } },
    interfaces: { i: { id: 'i', name: 'Store' } },
    relations: {}, attributes: {}, operations: {}, packages: {}, enums: {},
    archElements: { app: { id: 'app', viewpoint: 'C4', type: 'CONTAINER', name: 'App', traces: ['u', 'c', 'i'] } },
  }) as unknown as SemanticModel;

const traces = (m: SemanticModel | null | undefined) => m?.archElements?.app.traces;

describe('architecture traces', () => {
  it('offers named use cases, classes and interfaces', () => {
    expect(traceTargets(model()).map((x) => `${x.kind}:${x.name}`)).toEqual(['useCases:Save money', 'classes:Ledger', 'interfaces:Store']);
    expect(traceTargets(null)).toEqual([]);
  });

  it('drops a deleted target, leaving no empty list behind', () => {
    const m = model();
    clearArchTraces(m, 'u');
    expect(traces(m)).toEqual(['c', 'i']);
    clearArchTraces(m, 'c');
    clearArchTraces(m, 'i');
    expect('traces' in m.archElements!.app).toBe(false);
  });

  it('clears and reports the traces of a scenario like those of an element', () => {
    const m = model();
    m.archScenarios = { sc: { id: 'sc', viewpoint: 'C4', name: 'Buy', traces: ['u', 'c'], steps: [] } };
    clearArchTraces(m, 'u');
    expect(m.archScenarios.sc.traces).toEqual(['c']);
    delete (m.classes as Record<string, unknown>).c;
    expect(danglingTraces(m)).toContainEqual({ elementId: 'sc', name: 'Buy', count: 1 });
  });

  it('reports traces that point at nothing', () => {
    const m = model();
    expect(danglingTraces(m)).toEqual([]);
    delete (m.classes as Record<string, unknown>).c;
    expect(danglingTraces(m)).toEqual([{ elementId: 'app', name: 'App', count: 1 }]);
  });

  describe('cascades', () => {
    beforeEach(() => {
      useModelStore.setState({ model: model() });
      useVFSStore.getState().loadProject({
        id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'global', createdAt: 1, updatedAt: 1,
        nodes: {
          alone: { id: 'alone', type: 'FILE', name: 'alone', parentId: null, extension: '.luml', standalone: true, localModel: model(), content: null, createdAt: 1, updatedAt: 1 } as unknown as VFSFile,
        },
      });
      useModelStore.setState({ model: model() });
      undoManager.clear();
    });

    it('clears the trace when a class or interface is deleted, and undo brings it back', () => {
      useModelStore.getState().deleteClass('c');
      expect(traces(useModelStore.getState().model)).toEqual(['u', 'i']);
      useModelStore.getState().deleteInterface('i');
      expect(traces(useModelStore.getState().model)).toEqual(['u']);
      undoManager.undo('global');
      expect(traces(useModelStore.getState().model)).toEqual(['u', 'i']);
    });

    it('does the same in a standalone file', () => {
      const own = () => (useVFSStore.getState().project!.nodes.alone as VFSFile).localModel;
      standaloneModelOps('alone').deleteClass('c');
      standaloneModelOps('alone').deleteInterface('i');
      expect(traces(own())).toEqual(['u']);
    });
  });
});
