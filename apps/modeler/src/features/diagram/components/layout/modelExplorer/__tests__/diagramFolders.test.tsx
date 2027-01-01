/** Inside each kind's folder, one folder per diagram that draws its elements. */
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import ModelElementSections from '../ModelElementSections';
import { useVFSStore } from '../../../../../../store/project-vfs.store';
import type { SemanticModel, VFSFile } from '../../../../../../core/domain/vfs/vfs.types';

const named = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, { id, name: id }]));

const model = {
  actors: named('Socio', 'Lider', 'Correo', 'Suelto'),
  useCases: {},
  lifelines: { l1: { id: 'l1', name: '', represents: 'Correo' } },
  updatedAt: 1,
} as unknown as SemanticModel;

const file = (id: string, name: string, drawn: string[], extra: object = {}) =>
  ({
    id, name, type: 'FILE', parentId: null, extension: '.luml', isExternal: false, standalone: false,
    createdAt: 1, updatedAt: 1,
    content: { diagramId: id, nodes: drawn.map((elementId) => ({ id: `${id}-${elementId}`, elementId, x: 0, y: 0 })), edges: [] },
    ...extra,
  }) as unknown as VFSFile;

const load = (...files: VFSFile[]) =>
  useVFSStore.getState().loadProject({
    id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'g',
    nodes: Object.fromEntries(files.map((f) => [f.id, f])), createdAt: 1, updatedAt: 1,
  });

/** The folder headed `name`: its button and what hangs under it. */
const folder = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}\\s*\\d`) }).parentElement!.parentElement!;

describe('diagram folders in the model explorer', () => {
  beforeEach(() =>
    load(
      file('b', 'biblioteca.luml', ['Socio', 'Lider']),
      file('j', 'juntas.luml', ['Lider']),
      file('s', 'envio.luml', ['l1']),
      file('x', 'aparte.luml', ['Suelto'], { standalone: true }),
    ));

  it('lists each element under every diagram that draws it', () => {
    render(<ModelElementSections model={model} />);
    expect(within(folder('biblioteca')).getByText('Socio')).toBeTruthy();
    expect(within(folder('biblioteca')).getByText('Lider')).toBeTruthy();
    expect(within(folder('juntas')).getByText('Lider')).toBeTruthy();
    expect(within(folder('juntas')).queryByText('Socio')).toBeNull();
  });

  it('counts an actor that takes part in a sequence as drawn there', () => {
    render(<ModelElementSections model={model} />);
    expect(within(folder('envio')).getByText('Correo')).toBeTruthy();
  });

  it('puts what no project diagram draws in a folder of its own', () => {
    render(<ModelElementSections model={model} />);
    expect(within(folder('(No diagram|Sin diagrama)')).getByText('Suelto')).toBeTruthy();
    expect(screen.queryByText('aparte')).toBeNull();
  });

  it('tells apart diagrams of the same name by their folder', () => {
    const dir = { id: 'd', name: 'v2', type: 'FOLDER', parentId: null } as unknown as VFSFile;
    load(file('b', 'biblioteca.luml', ['Socio']), dir, file('c', 'biblioteca.luml', ['Lider'], { parentId: 'd' }));
    render(<ModelElementSections model={model} />);
    expect(within(folder('v2/biblioteca')).getByText('Lider')).toBeTruthy();
    expect(within(folder('biblioteca')).getByText('Socio')).toBeTruthy();
  });

  it('leaves a standalone file, which is one diagram, without them', () => {
    render(<ModelElementSections model={model} standaloneFileId="x" />);
    expect(screen.queryByText('biblioteca')).toBeNull();
    expect(screen.getByText('Suelto')).toBeTruthy();
  });
});
