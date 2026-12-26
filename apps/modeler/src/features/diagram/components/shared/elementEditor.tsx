/** What the properties dialogs of one element share: opening, drafting, titling. */
import { useState, type ComponentType } from 'react';
import { useEditingEntity } from '../../../../store/useEditingEntity';
import type { SemanticModel } from '../../../../core/domain/vfs/vfs.types';

export const TITLE_INPUT = 'w-full bg-transparent text-[#e2e8f0] text-base font-semibold focus:outline-none border-b border-transparent focus:border-[#f59e0b] transition-colors';

type Editing = ReturnType<typeof useEditingEntity<unknown>>;

export interface FormProps<T> {
  element: T;
  id: string;
  editing: Editing;
}

/**
 * Opens `Form` for the element being edited. The form is mounted per element and
 * reads it once, so typing is never overwritten by a change elsewhere.
 */
export function editorFor<T>(
  modal: string,
  find: (model: SemanticModel | null | undefined, id: string) => T | null,
  Form: ComponentType<FormProps<T>>,
) {
  return function Editor() {
    const editing = useEditingEntity<T>(modal, find);
    const element = editing.isOpen ? editing.getEntity() : null;
    if (!element || !editing.editingId) return null;
    return <Form key={editing.editingId} element={element} id={editing.editingId} editing={editing} />;
  };
}

export function useDraft<D>(initial: () => D) {
  const [draft, setDraft] = useState(initial);
  const set = (patch: Partial<D>) => setDraft((d) => ({ ...d, ...patch }));
  return [draft, set] as const;
}
