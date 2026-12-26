/**
 * State that follows a prop is refilled while rendering, not in an effect.
 * These pin what each of those used to do.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import '../../i18n/config';
import i18n from 'i18next';
import type Konva from 'konva';
import SyncStatusIndicator from '../../components/shared/SyncStatusIndicator';
import QuotaWarningDialog from '../../features/cloud/components/QuotaWarningDialog';
import NoteEditorModal from '../../features/diagram/components/modals/NoteEditorModal';
import { useViewportCuller } from '../../canvas/engine/useViewportCuller';
import { lockedAxis } from '../../canvas/layers/lockedAxis';
import { useSyncStore } from '../../store/sync.store';
import { QUOTA_BYTES } from '../../features/cloud/utils/payloadSize';

beforeEach(async () => { await i18n.changeLanguage('en'); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('the saved badge', () => {
  it('shows at once, fades after two seconds and comes back on the next save', () => {
    vi.useFakeTimers();
    useSyncStore.setState({ storageMode: 'cloud', syncStatus: 'saved', error: null });
    const { container } = render(<SyncStatusIndicator />);
    expect(container.textContent).not.toBe('');
    act(() => { vi.advanceTimersByTime(2_000); });
    expect(container.textContent).toBe('');
    act(() => { useSyncStore.setState({ syncStatus: 'saving' }); });
    act(() => { useSyncStore.setState({ syncStatus: 'saved' }); });
    expect(container.textContent).not.toBe('');
  });
});

describe('the quota warning', () => {
  const full = { used: QUOTA_BYTES } as never;

  it('opens once per page session, when the quota becomes full', () => {
    const view = render(<QuotaWarningDialog quota={{ used: 0 } as never} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    view.rerender(<QuotaWarningDialog quota={full} />);
    expect(screen.getByRole('dialog')).toBeTruthy();
    view.unmount();
    render(<QuotaWarningDialog quota={full} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('the note editor', () => {
  it('starts from the note each time it opens', () => {
    const props = { onClose: () => {}, onSave: () => {}, initialTitle: 'A', initialContent: 'first' };
    const view = render(<NoteEditorModal {...props} isOpen />);
    const body = () => screen.getByDisplayValue(/first|draft/) as HTMLTextAreaElement;
    fireEvent.change(body(), { target: { value: 'draft' } });
    view.rerender(<NoteEditorModal {...props} isOpen={false} />);
    view.rerender(<NoteEditorModal {...props} isOpen />);
    expect(body().value).toBe('first');
  });
});

describe('the viewport culler', () => {
  const bounds = new Map([
    ['near', { x: 0, y: 0, width: 10, height: 10 }],
    ['far', { x: 5000, y: 0, width: 10, height: 10 }],
  ]) as never;

  it('knows what is on screen as soon as there is something to draw', () => {
    const { result, rerender } = renderHook(
      ({ map }) => useViewportCuller({ x: 0, y: 0, scale: 1 }, 800, 600, map, true),
      { initialProps: { map: new Map() as never } },
    );
    expect(result.current.size).toBe(0);
    rerender({ map: bounds });
    expect([...result.current]).toEqual(['near']);
  });
});

describe('a drag held on one axis', () => {
  const node = { getStage: () => ({ x: () => 30, y: () => 40, scaleX: () => 2 }) } as unknown as Konva.Node;

  it('keeps the held coordinate under the pan and zoom, and frees the other', () => {
    expect(lockedAxis('x', 100).call(node, { x: 7, y: 9 })).toEqual({ x: 230, y: 9 });
    expect(lockedAxis('y', 100).call(node, { x: 7, y: 9 })).toEqual({ x: 7, y: 240 });
  });
});
