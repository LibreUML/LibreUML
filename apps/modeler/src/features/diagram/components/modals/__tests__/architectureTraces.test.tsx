/** Tracing an element from its dialog, against the real stores. */
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import ArchitecturePropsModal from '../ArchitecturePropsModal';
import { useModelStore } from '../../../../../store/model.store';
import { useVFSStore } from '../../../../../store/project-vfs.store';
import { useUiStore } from '../../../../../store/uiStore';
import type { SemanticModel } from '../../../../../core/domain/vfs/vfs.types';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en' } }),
}));

const model = () =>
  ({
    useCases: { u: { id: 'u', name: 'Save money' } },
    classes: { c: { id: 'c', name: 'Ledger' } },
    interfaces: {},
    archElements: {
      app: { id: 'app', viewpoint: 'C4', type: 'CONTAINER', name: 'App' },
      db: { id: 'db', viewpoint: 'C4', type: 'CONTAINER', name: 'Db' },
    },
    archRelations: { r: { id: 'r', viewpoint: 'C4', type: 'USES', sourceId: 'app', targetId: 'db', label: 'reads' } },
    updatedAt: 1,
  }) as unknown as SemanticModel;

const open = (id: string) => act(() => useUiStore.getState().openArchElementProps(id));
const type = (value: string) => act(() => void fireEvent.change(screen.getByLabelText('architecture.traces.add'), { target: { value } }));
const stored = () => useModelStore.getState().model!.archElements!.app.traces;

describe('traces in the element dialog', () => {
  beforeEach(() => {
    act(() => {
      useUiStore.setState({ activeModal: null, editingId: null });
      useVFSStore.getState().loadProject({
        id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'global', nodes: {}, createdAt: 1, updatedAt: 1,
      });
      useModelStore.setState({ model: model() });
    });
  });

  it('adds the first match with Enter without closing, and saves it', () => {
    render(<ArchitecturePropsModal />);
    open('app');
    type('save');
    // A cancelled keydown is what keeps the browser from submitting the form.
    let notCancelled = true;
    act(() => { notCancelled = fireEvent.keyDown(screen.getByLabelText('architecture.traces.add'), { key: 'Enter' }); });
    expect(notCancelled).toBe(false);
    type('led');
    act(() => void fireEvent.click(screen.getByRole('button', { name: /Ledger/ })));
    act(() => void fireEvent.click(screen.getByRole('button', { name: 'architecture.modal.save' })));
    expect(stored()).toEqual(['u', 'c']);
  });

  it('shows the use cases reached through what depends on the element', () => {
    act(() => {
      const m = model();
      m.archElements!.app.traces = ['u', 'c'];
      useModelStore.setState({ model: m });
    });
    render(<ArchitecturePropsModal />);
    open('db');
    const found = screen.getByTestId('arch-impact-usecases').textContent;
    expect(found).toContain('Save money');
    expect(found).not.toContain('Ledger');
  });
});
