/**
 * Deleting from the explorer: a folder keeps what it holds unless that is asked
 * for, never takes what it did not show, and one undo brings everything back.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '../../../../i18n/config';
import i18n from 'i18next';
import ProjectStructure from '../../components/layout/ProjectStructure';
import { deleteFromExplorer, folderContents } from '../controllers/explorerDelete';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { undoManager } from '../../../../core/undo/instance';

const folder = (id: string, parentId: string | null) =>
  ({ id, type: 'FOLDER' as const, name: id, parentId, createdAt: 1, updatedAt: 1 });
const file = (id: string, parentId: string | null, extra: object = {}) => ({
  id, type: 'FILE' as const, name: id, parentId, extension: '.luml' as const, diagramType: 'CLASS_DIAGRAM' as const,
  isExternal: false, standalone: false, createdAt: 1, updatedAt: 1,
  content: { diagramId: id, nodes: [], edges: [] }, ...extra,
});

// docs ─ notes ─ sketch, docs ─ orders, and two files the folder never shows.
const load = () => {
  useVFSStore.getState().loadProject({
    id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'global', createdAt: 1, updatedAt: 1,
    nodes: Object.fromEntries([
      folder('top', null),
      folder('docs', 'top'),
      folder('notes', 'docs'),
      file('sketch', 'notes'),
      file('orders', 'docs'),
      file('loose', 'docs', { standalone: true }),
      file('view', 'notes', { content: { diagramId: 'view', nodes: [], edges: [], archCodeOf: 'x' } }),
    ].map((n) => [n.id, n])),
  });
  useWorkspaceStore.setState({ openTabs: ['orders', 'view'], activeTabId: 'orders' });
  undoManager.clear();
};

const nodes = () => useVFSStore.getState().project!.nodes;
const places = () => Object.fromEntries(Object.values(nodes()).map((n) => [n.id, n.parentId]));
const before = { top: null, docs: 'top', notes: 'docs', sketch: 'notes', orders: 'docs', loose: 'docs', view: 'notes' };

beforeEach(async () => {
  await i18n.changeLanguage('en');
  useModelStore.setState({ model: null });
  load();
});
afterEach(cleanup);

describe('deleting a folder', () => {
  it('counts what it shows, at any depth', () => {
    expect(folderContents(nodes(), 'docs').map((n) => n.id).sort()).toEqual(['notes', 'orders', 'sketch']);
  });

  it('on its own leaves what it holds one level up, inner folders whole', () => {
    deleteFromExplorer('docs');
    expect(places()).toEqual({ top: null, notes: 'top', sketch: 'notes', orders: 'top', loose: 'top', view: 'notes' });
    expect(useWorkspaceStore.getState().openTabs).toEqual(['orders', 'view']);
  });

  it('with its contents takes what it shows and closes those tabs, sparing the rest', () => {
    deleteFromExplorer('docs', { withContents: true });
    expect(places()).toEqual({ top: null, loose: null, view: null });
    expect(useWorkspaceStore.getState().openTabs).toEqual(['view']);
  });

  it.each([false, true])('is one step, undone from any diagram (contents: %s)', (withContents) => {
    deleteFromExplorer('docs', { withContents });
    undoManager.undo('view');
    expect(places()).toEqual(before);
    expect(undoManager.canUndo('view')).toBe(false);
    undoManager.redo('view');
    expect(nodes().docs).toBeUndefined();
  });

  it('keeps what was done afterwards when it is undone', () => {
    deleteFromExplorer('docs', { withContents: true });
    useVFSStore.getState().createFile(null, 'later', 'CLASS_DIAGRAM', '.luml');
    undoManager.undo();
    expect(Object.values(nodes()).map((n) => n.name)).toEqual(expect.arrayContaining(['later', 'sketch']));
  });
});

describe('deleting one file', () => {
  it('closes its tab and comes back with one undo', () => {
    deleteFromExplorer('orders');
    expect(nodes().orders).toBeUndefined();
    expect(useWorkspaceStore.getState().openTabs).toEqual(['view']);
    undoManager.undo('view');
    expect(nodes().orders?.parentId).toBe('docs');
  });
});

describe('the explorer asks first', () => {
  const askToDelete = (name: string) => {
    fireEvent.contextMenu(screen.getByText(name));
    fireEvent.click(screen.getByText('Delete'));
  };

  it('keeping the contents unless the box is ticked, every time', () => {
    render(<ProjectStructure />);
    askToDelete('top');
    const box = () => screen.getByRole('checkbox') as HTMLInputElement;
    expect(box().checked).toBe(false);
    fireEvent.click(box());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(places()).toEqual(before);

    askToDelete('top');
    expect(box().checked).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(nodes().top).toBeUndefined();
    expect(nodes().docs?.parentId).toBeNull();
    expect(nodes().orders).toBeTruthy();
  });

  it('and takes them when it is', () => {
    render(<ProjectStructure />);
    askToDelete('top');
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(nodes().orders).toBeUndefined();
  });

  it('but not about a folder with nothing to show', () => {
    useVFSStore.getState().createFolder(null, 'empty');
    render(<ProjectStructure />);
    askToDelete('empty');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(Object.values(nodes()).some((n) => n.name === 'empty')).toBe(false);
  });
});
