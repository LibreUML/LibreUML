/** @vitest-environment jsdom */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '../../../../../i18n/config';
import GlobalDeleteModal from '../GlobalDeleteModal';
import { useModelStore } from '../../../../../store/model.store';
import { useUiStore } from '../../../../../store/uiStore';

describe('GlobalDeleteModal', () => {
  beforeEach(() => {
    useModelStore.getState().resetModel();
    useModelStore.getState().initModel('m');
  });

  it('does not delete when Enter is pressed on Cancel, where it opens', () => {
    const id = useModelStore.getState().createClass({ name: 'Persona', attributeIds: [], operationIds: [] });
    useUiStore.setState({ activeModal: 'global-delete', editingId: id });
    render(<GlobalDeleteModal />);
    const focused = document.activeElement as HTMLElement;
    expect(focused.tagName).toBe('BUTTON');
    fireEvent.keyDown(focused, { key: 'Enter' });
    expect(useModelStore.getState().model!.classes[id]).toBeDefined();
    expect(screen.getByText(/Persona/)).toBeTruthy();
  });
});
