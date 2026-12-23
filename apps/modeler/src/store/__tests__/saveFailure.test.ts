/** A write that does not reach the disk is known about, and costs no data. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hasSaveFailed, useSaveStatus } from '../../adapters/storage/saveStatus';
import { storageAdapter } from '../../adapters/storage/storage.adapter';
import { useVFSStore, writeProject } from '../project-vfs.store';
import { useModelStore } from '../model.store';
import { downloadProject, parseLumlFile } from '../../services/projectIO.service';
import type { SemanticModel, VFSFile } from '../../core/domain/vfs/vfs.types';

const KEY = 'libreuml-vfs-storage';
const SNAPSHOT = 'libreuml-autosave-snapshot';

/** localStorage with room for `capacity` characters. */
function disk(capacity: number) {
  const data = new Map<string, string>();
  const used = (except: string) => [...data].reduce((n, [k, v]) => (k === except ? n : n + v.length), 0);
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => {
      if (used(k) + v.length > capacity) throw new DOMException('full', 'QuotaExceededError');
      data.set(k, v);
    },
  };
}

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => useSaveStatus.setState({ failed: {} }));

describe('a write that fails', () => {
  it('is reported as a full disk until a later write succeeds', () => {
    vi.stubGlobal('localStorage', disk(5));
    storageAdapter.setItem(KEY, 'much too long');
    expect(useSaveStatus.getState().failed).toEqual({ [KEY]: 'full' });
    storageAdapter.setItem('other', 'ok');
    expect(hasSaveFailed(KEY)).toBe(true);
    storageAdapter.setItem(KEY, 'ok');
    expect(hasSaveFailed(KEY)).toBe(false);
  });
});

describe('the old second copy of the project', () => {
  it('is dropped once the project is written', () => {
    const d = disk(100);
    vi.stubGlobal('localStorage', d);
    d.setItem(SNAPSHOT, 'old copy');
    writeProject(KEY, 'new', true);
    expect([...d.data.keys()]).toEqual([KEY]);
  });

  it('is kept while the project has no model to replace it with', () => {
    const d = disk(100);
    vi.stubGlobal('localStorage', d);
    d.setItem(SNAPSHOT, 'old copy');
    writeProject(KEY, 'new', false);
    expect(d.getItem(SNAPSHOT)).toBe('old copy');
  });

  it('is set aside when that is what makes the project fit', () => {
    const d = disk(20);
    vi.stubGlobal('localStorage', d);
    d.setItem(SNAPSHOT, 'x'.repeat(15));
    writeProject(KEY, 'y'.repeat(10), true);
    expect(d.getItem(KEY)).toBe('y'.repeat(10));
    expect(hasSaveFailed(KEY)).toBe(false);
  });

  it('is put back when setting it aside was not enough', () => {
    const d = disk(20);
    vi.stubGlobal('localStorage', d);
    d.setItem(SNAPSHOT, 'x'.repeat(15));
    writeProject(KEY, 'y'.repeat(30), true);
    expect(d.getItem(SNAPSHOT)).toBe('x'.repeat(15));
    expect(hasSaveFailed(KEY)).toBe(true);
  });
});

describe('the rescue copy', () => {
  const model = (name: string) =>
    ({ id: 'm', classes: {}, interfaces: {}, enums: {}, packages: {}, relations: {}, attributes: {}, operations: {},
      archElements: { [name]: { id: name, viewpoint: 'C4', type: 'SYSTEM', name } }, updatedAt: 1 }) as unknown as SemanticModel;
  const file = (id: string, extra: object) =>
    ({ id, type: 'FILE', name: id, parentId: null, extension: '.luml', diagramType: 'ARCHITECTURE_DIAGRAM',
      isExternal: false, createdAt: 1, updatedAt: 1, content: { diagramId: id, nodes: [{ id: 'vn', elementId: id, x: 1, y: 2 }], edges: [] }, ...extra }) as unknown as VFSFile;

  const backup = async (options?: { includeStandalone?: boolean }) => {
    let blob: Blob | undefined;
    vi.stubGlobal('URL', { createObjectURL: (b: Blob) => { blob = b; return 'blob:x'; }, revokeObjectURL: () => {} });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await downloadProject(options);
    click.mockRestore();
    const parsed = await parseLumlFile(new File([blob!], 'p.luml.zip'));
    if (parsed.exportType !== 'project') throw new Error('not a project');
    return parsed.project;
  };

  beforeEach(() => {
    useVFSStore.getState().loadProject({
      id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'm', createdAt: 1, updatedAt: 1, semanticModel: model('inside'),
      nodes: { inside: file('inside', { standalone: false }), alone: file('alone', { standalone: true, localModel: model('alone') }) },
    });
    useModelStore.setState({ model: model('inside') });
  });

  it('brings back standalone files with their own elements and positions', async () => {
    const project = await backup({ includeStandalone: true });
    const alone = project.nodes.alone as VFSFile;
    expect(alone.localModel?.archElements?.alone?.name).toBe('alone');
    expect((alone.content as { nodes: unknown[] }).nodes).toHaveLength(1);
    expect(project.semanticModel?.archElements?.inside).toBeDefined();
  });

  it('can be opened again even if the project had no entry for its model', async () => {
    const project = await backup();
    expect(project.nodes.m).toMatchObject({ type: 'FILE', extension: '.model' });
  });

  it('is not what saving the project does: that still leaves standalone files out', async () => {
    const project = await backup();
    expect(Object.keys(project.nodes).filter((id) => id !== project.domainModelId)).toEqual(['inside']);
  });
});
