import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useResetOn } from '../../../../hooks/useResetOn';
import ConfirmationModal from '../../../../components/shared/ConfirmationModal';
import { useUiStore } from '../../../../store/uiStore';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { archDeletionImpact, deleteArchElement } from '../../hooks/controllers/architectureDiagram';

/**
 * Asked only when deleting an element takes more than itself: its parts, its
 * running copies, the messages of a scenario, or a diagram that opens it. It says what goes before anything does.
 */
export default function ArchitectureDeleteConfirm() {
  const { t } = useTranslation();
  const open = useUiStore((s) => s.activeModal === 'arch-delete-confirm');
  const elementId = useUiStore((s) => s.editingId);
  const closeModals = useUiStore((s) => s.closeModals);
  const fileId = useWorkspaceStore((s) => s.activeTabId);
  const impact = open && fileId && elementId ? archDeletionImpact(fileId, elementId) : null;
  const [withDiagrams, setWithDiagrams] = useState(true);
  // Each question starts from the default, whatever the last answer was.
  useResetOn([open, elementId], () => setWithDiagrams(true));
  if (!impact || !fileId || !elementId) return null;

  const lines = [
    t('architecture.delete.intro', { name: impact.name }),
    impact.parts > 0 ? t('architecture.delete.parts', { count: impact.parts }) : '',
    impact.instances.count > 0
      ? t('architecture.delete.instances', { count: impact.instances.count, names: impact.instances.environments.join(', ') })
      : '',
    impact.relations > 0 ? t('architecture.delete.relations', { count: impact.relations }) : '',
    impact.steps > 0 ? t('architecture.delete.steps', { count: impact.steps }) : '',
    impact.diagrams.length > 0 && !withDiagrams ? t('architecture.delete.diagrams', { names: impact.diagrams.join(', ') }) : '',
    t('architecture.delete.undo'),
  ];

  return (
    <ConfirmationModal
      isOpen
      title={t('architecture.delete.title')}
      confirmLabel={t('architecture.delete.confirm')}
      message={lines.filter(Boolean).join(' ')}
      onConfirm={() => { deleteArchElement(fileId, elementId, { withDiagrams }); closeModals(); }}
      onCancel={closeModals}
    >
      {impact.diagrams.length > 0 && (
        <label className="flex items-start gap-2 text-sm text-text-secondary cursor-pointer">
          <input type="checkbox" className="mt-1" checked={withDiagrams} onChange={(e) => setWithDiagrams(e.target.checked)} />
          <span>{t('architecture.delete.removeDiagrams', { names: impact.diagrams.join(', ') })}</span>
        </label>
      )}
    </ConfirmationModal>
  );
}
