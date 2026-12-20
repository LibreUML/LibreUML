import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ActivityBar from '../ActivityBar';
import { useVFSStore } from '../../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../../store/workspace.store';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const open = (diagramType: string) =>
  act(() => {
    useVFSStore.setState({ project: { nodes: { f: { id: 'f', type: 'FILE', diagramType } } } } as never);
    useWorkspaceStore.setState({ activeTabId: 'f' } as never);
  });

afterEach(cleanup);

describe('ActivityBar — Get started button', () => {
  it('only shows on ER diagrams, the ones that have a guide', () => {
    render(<ActivityBar activeTab="structure" onTabChange={() => {}} />);
    open('CLASS_DIAGRAM');
    expect(screen.queryByTitle('activityBar.getStarted')).toBeNull();
    open('ER_DIAGRAM');
    expect(screen.getByTitle('activityBar.getStarted')).toBeTruthy();
  });
});
