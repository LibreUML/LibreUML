/**
 * The register's interface against the REAL stores: write a draft, link it,
 * accept it, find it from the element it is about, and replace it.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import DecisionsPanel from '../components/DecisionsPanel';
import DecisionModal from '../components/DecisionModal';
import DecisionsAboutModal from '../components/DecisionsAbout';
import { useModelStore } from '../../../store/model.store';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useUiStore } from '../../../store/uiStore';
import { decisionOps, readRegister } from '../../../store/decisionOps';
import { undoManager } from '../../../core/undo/instance';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en' } }),
}));

const register = () => readRegister(useModelStore.getState().model);
const all = () => Object.values(register().decisions);
const click = (name: string | RegExp) => act(() => void fireEvent.click(screen.getByRole('button', { name })));
const type = (label: string, value: string) =>
  act(() => void fireEvent.change(screen.getByLabelText(label), { target: { value } }));

function App() {
  return (
    <>
      <DecisionsPanel />
      <DecisionsAboutModal />
      <DecisionModal />
    </>
  );
}

function writeDraft() {
  click(/decisions\.new$/);
  type('decisions.section.title', 'Keep it local');
  type('decisions.section.context', 'No server.');
  type('decisions.section.decision', 'Store on device.');
}

describe('decision register interface', () => {
  beforeEach(() => {
    act(() => {
      useUiStore.setState({ activeModal: null, editingId: null });
      useVFSStore.getState().loadProject({
        id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'global',
        nodes: {}, createdAt: 1, updatedAt: 1,
      });
      useModelStore.getState().initModel('global');
      useModelStore.getState().addArchElement({ viewpoint: 'C4', type: 'SYSTEM', name: 'Gastos' });
    });
    undoManager.clear();
  });

  it('creates a draft, keeps its text when the dialog closes, and lists it', () => {
    render(<App />);
    writeDraft();
    click('decisions.close');
    expect(all()).toHaveLength(1);
    expect(all()[0]).toMatchObject({ status: 'DRAFT', title: 'Keep it local', context: 'No server.' });
    expect(screen.getByText('Keep it local')).toBeTruthy();
  });

  it('cannot be accepted until it says something, and asks before sealing', () => {
    render(<App />);
    click(/decisions\.new$/);
    const accept = () => screen.getByRole('button', { name: 'decisions.accept' }) as HTMLButtonElement;
    expect(accept().disabled).toBe(true);
    type('decisions.section.title', 'T');
    type('decisions.section.context', 'C');
    expect(accept().disabled).toBe(true);
    type('decisions.section.decision', 'D');
    expect(accept().disabled).toBe(false);
    click('decisions.accept');
    expect(screen.getByText('decisions.confirmAcceptUnlinked')).toBeTruthy();
    expect(all()[0].status).toBe('DRAFT');
  });

  it('links by name, seals on acceptance and then shows a record that cannot be edited', () => {
    render(<App />);
    writeDraft();
    type('decisions.addLink', 'gas');
    click(/Gastos/);
    click('decisions.accept');
    expect(screen.getByText('decisions.confirmAccept')).toBeTruthy();
    click('decisions.acceptNow');

    expect(all()[0]).toMatchObject({ status: 'ACCEPTED', number: 1, decision: 'Store on device.' });
    expect(all()[0].links.map((l) => l.label)).toEqual(['Gastos']);
    const modal = within(screen.getByTestId('decision-modal'));
    expect(modal.queryByRole('textbox')).toBeNull();
    expect(modal.queryByRole('button', { name: /removeLink/ })).toBeNull();
    expect(modal.getByText('ADR-0001')).toBeTruthy();
  });

  it('is found from the element it is about, and can be written from there', () => {
    render(<App />);
    const elementId = Object.keys(useModelStore.getState().model!.archElements!)[0];
    act(() => useUiStore.getState().openDecisionsAbout(elementId));
    expect(screen.getByText('decisions.noneAbout')).toBeTruthy();
    click('decisions.newAboutThis');
    expect(all()[0].links).toEqual([{ kind: 'element', id: elementId, label: 'Gastos' }]);
    expect(useUiStore.getState().activeModal).toBe('decision');

    act(() => useUiStore.getState().openDecisionsAbout(elementId));
    expect(within(screen.getByTestId('decisions-about')).getByText('decisions.untitled')).toBeTruthy();
  });

  it('replaces an accepted decision with a linked draft, once', () => {
    render(<App />);
    let id = '';
    act(() => {
      const out = decisionOps.create({ title: 'Old', links: [{ kind: 'element', id: 'x', label: 'Gone thing' }] });
      if (!out.ok) throw new Error();
      id = out.id;
      decisionOps.update(id, { context: 'c', decision: 'd' });
      decisionOps.accept(id);
      useUiStore.getState().openDecision(id);
    });
    // A target that no longer exists is shown under the name it had.
    expect(within(screen.getByTestId('decision-links')).getByText('Gone thing')).toBeTruthy();
    expect(screen.getByText('decisions.gone')).toBeTruthy();

    click('decisions.supersede');
    const draft = all().find((d) => d.status === 'DRAFT')!;
    expect(draft).toMatchObject({ supersedes: id, title: 'Old' });
    expect(draft.links).toHaveLength(1);

    act(() => useUiStore.getState().openDecision(id));
    click('decisions.openReplacement');
    expect(all()).toHaveLength(2);
    expect(useUiStore.getState().editingId).toBe(draft.id);
  });

  it('filters the list by status and deletes a draft only after confirming', () => {
    render(<App />);
    writeDraft();
    click('decisions.close');
    click('decisions.status.ACCEPTED');
    expect(screen.queryByText('Keep it local')).toBeNull();
    click('decisions.all');
    act(() => void fireEvent.click(screen.getByText('Keep it local')));
    click(/decisions\.deleteDraft/);
    expect(all()).toHaveLength(1);
    click('decisions.deleteDraft');
    expect(all()).toHaveLength(0);
  });
});
