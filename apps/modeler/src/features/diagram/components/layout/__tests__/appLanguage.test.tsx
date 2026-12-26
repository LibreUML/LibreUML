import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import i18n from 'i18next';
import '../../../../../i18n/config';
import StatusBar from '../StatusBar';
import CreateFileModal from '../CreateFileModal';
import { useVFSStore } from '../../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../../store/workspace.store';

// The cloud dialogs the bar hosts have nothing to do with its words.
vi.mock('../../../../cloud/components/ConflictResolutionDialog', () => ({ default: () => null, ConflictResolutionDialog: () => null }));
vi.mock('../../../../cloud/components/UploadLocalProject', () => ({ default: () => null, UploadLocalProject: () => null }));

beforeAll(() => i18n.changeLanguage('es'));
afterAll(() => i18n.changeLanguage('en'));
afterEach(cleanup);

const openFile = (diagramType: string) =>
  act(() => {
    useVFSStore.setState({ project: { nodes: { f: { id: 'f', type: 'FILE', name: 'Tienda', diagramType } } } } as never);
    useWorkspaceStore.setState({ activeTabId: 'f' } as never);
  });

describe('the frame around the canvas speaks the app language', () => {
  it('names undo, redo and the kind of diagram open', () => {
    openFile('DEPLOYMENT_DIAGRAM');
    render(<MemoryRouter><StatusBar /></MemoryRouter>);
    expect(screen.getByText('Deshacer')).toBeTruthy();
    expect(screen.getByText('Rehacer')).toBeTruthy();
    expect(screen.getByText('Despliegue')).toBeTruthy();
    expect(screen.queryByText('DEPLOYMENT_DIAGRAM')).toBeNull();
  });

  it('names every kind of diagram when creating a file', () => {
    render(<CreateFileModal isOpen onClose={() => {}} />);
    for (const name of ['Clases', 'Casos de uso', 'Secuencia', 'Actividad', 'Estados', 'Despliegue', 'Arquitectura']) {
      expect(screen.getByText(name)).toBeTruthy();
    }
  });
});
