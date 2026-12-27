import { beforeEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { importMermaid } from '../import';
import { useProjectProblems } from '../../../features/diagram/hooks/useProjectProblems';
import { useModelStore } from '../../../store/model.store';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../store/workspace.store';
import { undoManager } from '../../../core/undo/instance';
import type { DiagramView, SemanticModel, VFSFile } from '../../../core/domain/vfs/vfs.types';

const model = () => useModelStore.getState().model!;
const files = () => Object.values(useVFSStore.getState().project!.nodes).filter((n): n is VFSFile => n.type === 'FILE' && n.extension === '.luml');
const view = (file: VFSFile) => file.content as DiagramView;
const byName = (m: SemanticModel, name: string) => Object.values(m.classes).filter((c) => c.name === name);

beforeEach(() => {
  undoManager.clear();
  useWorkspaceStore.getState().closeAllTabs();
  const now = Date.now();
  useVFSStore.getState().loadProject({
    id: 'p', projectName: 'P', version: '1', domainModelId: 'm', createdAt: now, updatedAt: now,
    nodes: { d: { id: 'd', name: 'diagrams', type: 'FOLDER', parentId: null, createdAt: now, updatedAt: now } },
  });
  useModelStore.getState().initModel('m');
});

describe('importing Mermaid into the project', () => {
  it('uses the class the project already has, adding only what it lacks', async () => {
    const id = useModelStore.getState().createClass({ name: 'Order', attributeIds: [], operationIds: [], visibility: 'public', isAbstract: false });
    useModelStore.getState().setElementMembers(id, [
      { id: 'a1', kind: 'ATTRIBUTE', name: 'total', type: 'Money', visibility: 'private' },
    ], []);
    const report = await importMermaid('classDiagram\nclass Order {\n+int total\n+String code\n+pay()\n}\nOrder --> Customer', { mode: 'project' });

    expect(byName(model(), 'Order').map((c) => c.id)).toEqual([id]);
    expect(model().classes[id].attributeIds.map((a) => [model().attributes[a].name, model().attributes[a].type])).toEqual([['total', 'Money'], ['code', 'String']]);
    expect([report.added, report.matched]).toEqual([1, 1]);
    const [file] = files();
    expect(file.parentId).toBe('d');
    expect(view(file).nodes.some((n) => n.elementId === id)).toBe(true);
    expect(Object.values(model().relations)[0].sourceId).toBe(id);
  });

  it('importing the same text again adds a drawing, not elements', async () => {
    const text = 'classDiagram\nclass A { +run() }\nA --> B : uses\nA --> B : uses\nA <|-- C';
    await importMermaid(text, { mode: 'project', name: 'X' });
    const before = [Object.keys(model().classes).length, Object.keys(model().relations).length, Object.keys(model().operations).length];
    await importMermaid(text, { mode: 'project', name: 'X' });
    expect([Object.keys(model().classes).length, Object.keys(model().relations).length, Object.keys(model().operations).length]).toEqual(before);
    expect(before).toEqual([3, 3, 1]);
    expect(files().map((f) => f.name)).toEqual(['X', 'X 2']);
    expect(view(files()[1]).edges).toHaveLength(3);
  });

  it('keeps two classes of the same name in different packages apart', async () => {
    useModelStore.getState().createClass({ name: 'Order', packageName: 'legacy', attributeIds: [], operationIds: [], visibility: 'public', isAbstract: false });
    await importMermaid('classDiagram\nnamespace sales {\nclass Order\n}', { mode: 'project' });
    expect(byName(model(), 'Order').map((c) => c.packageName)).toEqual(['legacy', 'sales']);
  });

  it('points lifelines at the classes and calls at their operations', async () => {
    await importMermaid('```mermaid\nclassDiagram\nclass Shop { +pay(int total) }\n```\n```mermaid\nsequenceDiagram\nactor User\nUser->>Shop: pay(total)\nShop-->>User: ok\n```', { mode: 'project' });
    const shop = byName(model(), 'Shop')[0];
    const lifeline = Object.values(model().lifelines!).find((l) => l.name === 'Shop')!;
    expect([lifeline.represents, lifeline.participantKind]).toEqual([shop.id, 'CLASS']);
    const call = Object.values(model().messages!).find((m) => m.messageKind === 'SYNC')!;
    expect(call.operationId).toBe(shop.operationIds[0]);
    expect(files().map((f) => f.diagramType)).toEqual(['CLASS_DIAGRAM', 'SEQUENCE_DIAGRAM']);
  });

  it('makes an actor of the project once, and reports no errors', async () => {
    const text = 'sequenceDiagram\nactor Customer\nCustomer->>Web: open\nalt found\nWeb-->>Customer: page\nelse gone\nWeb-->>Customer: sorry\nend';
    await importMermaid(text, { mode: 'project' });
    await importMermaid(text, { mode: 'project' });
    const actors = Object.values(model().actors);
    expect(actors.map((a) => a.name)).toEqual(['Customer']);
    expect(Object.values(model().lifelines!).filter((l) => l.represents === actors[0].id)).toHaveLength(2);
    const { result } = renderHook(() => useProjectProblems());
    expect(result.current.problems.map((p) => p.message)).toEqual([]);
  });

  it('is one undo step for model and drawing, and comes back whole', async () => {
    await importMermaid('classDiagram\nA --> B', { mode: 'project' });
    const file = () => files()[0];
    undoManager.undo();
    expect([Object.keys(model().classes).length, view(file()).nodes.length]).toEqual([0, 0]);
    undoManager.redo();
    expect([Object.keys(model().classes).length, view(file()).nodes.length, view(file()).edges.length]).toEqual([2, 2, 1]);
  });
});

describe('importing Mermaid on its own', () => {
  it('keeps the elements in the file, away from the project', async () => {
    await importMermaid('sequenceDiagram\nA->>B: hi', { mode: 'standalone', name: 'Talk' });
    const [file] = files();
    expect([file.name, file.standalone, file.parentId]).toEqual(['Talk', true, null]);
    expect(Object.keys(file.localModel!.lifelines!)).toHaveLength(2);
    expect(Object.keys(model().lifelines ?? {})).toHaveLength(0);
    expect(view(file).nodes.every((n) => file.localModel!.lifelines![n.elementId])).toBe(true);
  });

  it('makes a project when there is none', async () => {
    useVFSStore.getState().closeProject();
    const report = await importMermaid('classDiagram\nclass A', { mode: 'standalone' });
    expect(report.diagrams).toHaveLength(1);
    expect(files()).toHaveLength(1);
  });
});

it('is called what the user says, then what the text says, then after its file', async () => {
  const titled = '---\ntitle: Shop\n---\nclassDiagram\nclass A';
  await importMermaid(titled, { mode: 'project', name: 'Mine', fallback: 'file' });
  await importMermaid(titled, { mode: 'project', fallback: 'file' });
  await importMermaid('classDiagram\nclass A', { mode: 'project', fallback: 'file' });
  expect(files().map((f) => f.name)).toEqual(['Mine', 'Shop', 'file']);
});

it('touches nothing when there is nothing to read', async () => {
  const report = await importMermaid('flowchart TD\nA-->B', { mode: 'project' });
  expect([report.unsupported, report.diagrams]).toEqual([['flowchart'], []]);
  expect(files()).toHaveLength(0);
  expect((await importMermaid('hello', { mode: 'project' })).diagrams).toEqual([]);
});
