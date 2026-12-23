import { useTranslation } from 'react-i18next';
import ConfirmationModal from '../../../../components/shared/ConfirmationModal';
import { useUiStore } from '../../../../store/uiStore';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { addStandaloneToProject } from '../../actions/addStandaloneToProject';
import { openArchitectureLevel } from '../../hooks/controllers/architectureDiagram';

/**
 * Opening a level from a standalone file: the levels share one repository, so
 * the file has to join the project first. Asked, never done on its own.
 */
export default function ArchitectureJoinConfirm() {
  const { t } = useTranslation();
  const open = useUiStore((s) => s.activeModal === 'arch-join-confirm');
  const elementId = useUiStore((s) => s.editingId);
  const level = useUiStore((s) => s.archJoinLevel);
  const closeModals = useUiStore((s) => s.closeModals);
  const fileId = useWorkspaceStore((s) => s.activeTabId);
  if (!open || !fileId || !elementId || !level) return null;

  const join = () => {
    closeModals();
    const added = addStandaloneToProject(fileId);
    // Joining gives every element a new id.
    if (added.ok) openArchitectureLevel(added.idMap?.get(elementId) ?? elementId, level);
  };

  return (
    <ConfirmationModal
      isOpen
      title={t('architecture.join.title')}
      message={t('architecture.join.message')}
      confirmLabel={t('architecture.join.confirm')}
      onConfirm={join}
      onCancel={closeModals}
    />
  );
}
