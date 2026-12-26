import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import ConfirmationModal from '../../../../components/shared/ConfirmationModal';
import { useResetOn } from '../../../../hooks/useResetOn';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { folderContents } from '../../hooks/controllers/explorerDelete';

const NAMED = 5;

interface FolderDeleteConfirmProps {
  /** The folder being deleted, or null when nothing is asked. */
  folderId: string | null;
  onConfirm: (withContents: boolean) => void;
  onCancel: () => void;
}

export default function FolderDeleteConfirm({ folderId, onConfirm, onCancel }: FolderDeleteConfirmProps) {
  const { t } = useTranslation();
  const nodes = useVFSStore((s) => s.project?.nodes);
  const [withContents, setWithContents] = useState(false);
  // Deleting what is inside is asked for each time, never remembered.
  useResetOn([folderId], () => setWithContents(false));

  const folder = folderId ? nodes?.[folderId] : undefined;
  if (!nodes || !folder) return null;

  const inside = folderContents(nodes, folder.id);
  const names = inside.slice(0, NAMED).map((n) => n.name).join(', ')
    + (inside.length > NAMED ? ` +${inside.length - NAMED}` : '');

  return (
    <ConfirmationModal
      isOpen
      title={t('projectStructure.deleteFolder.title')}
      message={t('projectStructure.deleteFolder.message', { name: folder.name })}
      confirmLabel={t('ui.delete')}
      onConfirm={() => onConfirm(withContents)}
      onCancel={onCancel}
    >
      <label className="flex items-start gap-2 text-sm text-text-secondary cursor-pointer">
        <input type="checkbox" className="mt-1" checked={withContents} onChange={(e) => setWithContents(e.target.checked)} />
        <span>{t('projectStructure.deleteFolder.withContents', { total: inside.length, names })}</span>
      </label>
      <p className="mt-2 text-xs text-text-muted">
        {t(withContents ? 'projectStructure.deleteFolder.modelStays' : 'projectStructure.deleteFolder.kept')}
      </p>
    </ConfirmationModal>
  );
}
