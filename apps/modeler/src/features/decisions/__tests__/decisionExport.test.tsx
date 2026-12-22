import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import en from '../../../i18n/locales/en.json';
import es from '../../../i18n/locales/es.json';
import DecisionExportModal from '../components/DecisionExportModal';
import { DOC_STRING_KEYS, docStrings } from '../docStrings';
import { zipRegister } from '../downloadRegister';
import { useModelStore } from '../../../store/model.store';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useUiStore } from '../../../store/uiStore';
import { decisionOps, readRegister } from '../../../store/decisionOps';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string) => k,
    i18n: { language: 'es-CO', getFixedT: (lng: string) => (k: string) => `${lng}.${k}` },
  }),
}));

function seal(title: string, supersedes?: string) {
  const out = decisionOps.create({ title, supersedes });
  if (!out.ok) throw new Error();
  decisionOps.update(out.id, { context: 'c', decision: 'd' });
  decisionOps.accept(out.id);
  return out.id;
}

describe('decision export', () => {
  beforeEach(() => {
    act(() => {
      useVFSStore.getState().loadProject({
        id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'global',
        nodes: {}, createdAt: 1, updatedAt: 1,
      });
      useModelStore.getState().initModel('global');
      const old = seal('Old way');
      seal('New way', old);
      decisionOps.create({ title: 'Unfinished' });
      useUiStore.getState().openDecisionExport();
    });
  });

  it('has a heading for every key in both languages', () => {
    for (const locale of [en, es]) {
      expect(Object.keys(locale.decisions.document).sort()).toEqual([...DOC_STRING_KEYS].sort());
    }
  });

  it('zips the sealed records and the index', () => {
    const zip = zipRegister(readRegister(useModelStore.getState().model), docStrings((k) => k), 'P');
    expect(Object.keys(zip.files).sort()).toEqual(['0001-old-way.md', '0002-new-way.md', 'README.md']);
  });

  it('starts from the interface language and the decisions that still hold', () => {
    render(<DecisionExportModal />);
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('es');
    const boxes = screen.getAllByRole('checkbox') as HTMLInputElement[];
    expect(boxes.map((b) => b.checked)).toEqual([false, true]);

    act(() => void fireEvent.click(screen.getByRole('button', { name: 'decisions.exportDialog.writeStory' })));
    const story = () => screen.getByLabelText('decisions.exportDialog.storyText') as HTMLTextAreaElement;
    expect(story().value).toContain('**New way**');
    expect(story().value).not.toContain('**Old way**');
    expect(story().value).toContain('es.decisions.document.storyHook');

    // A different language or choice makes the old text stale.
    act(() => void fireEvent.change(screen.getByRole('combobox'), { target: { value: 'en' } }));
    expect(screen.queryByLabelText('decisions.exportDialog.storyText')).toBeNull();
    act(() => void fireEvent.click(boxes[1]));
    expect((screen.getByRole('button', { name: 'decisions.exportDialog.writeStory' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
