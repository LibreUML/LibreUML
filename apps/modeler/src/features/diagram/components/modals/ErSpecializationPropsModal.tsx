import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useEditingEntity } from '../../../../store/useEditingEntity';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import type { IRErSpecialization } from '../../../../core/domain/vfs/vfs.types';
import { applyUpdateErSpecialization } from '../../../../store/erModelOps';
import { saveErElementProps } from '../../hooks/controllers/erCommands';
import ErModalShell from './erModalShell';

/** Disjoint / overlapping and total / partial of an inheritance circle. */
export default function ErSpecializationPropsModal() {
  const { t } = useTranslation();
  const { isOpen, editingId, closeModals, getEntity } = useEditingEntity<IRErSpecialization>(
    'er-specialization-props',
    (model, id) => model?.erSpecializations?.[id] ?? null,
  );
  const activeTabId = useWorkspaceStore((s) => s.activeTabId);
  const [isDisjoint, setIsDisjoint] = useState(true);
  const [isTotal, setIsTotal] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const spec = getEntity();
    if (!spec) return;
    setIsDisjoint(spec.isDisjoint);
    setIsTotal(spec.isTotal);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingId]);

  if (!isOpen || !editingId) return null;

  const save = () => {
    if (activeTabId) {
      saveErElementProps(activeTabId, 'Edit Inheritance', (model) => {
        applyUpdateErSpecialization(model, editingId, { isDisjoint, isTotal });
      });
    }
    closeModals();
  };

  return (
    <ErModalShell
      testId="er-specialization-props" label={t('er.modal.specialization')} accent="#0d9488"
      onClose={closeModals} onSave={save}
      title={<span className="text-[#e2e8f0] text-base font-semibold">ISA</span>}
    >
      <label className="flex items-center gap-2 text-sm text-[#cbd5e1] cursor-pointer">
        <input type="checkbox" checked={isDisjoint} onChange={(e) => setIsDisjoint(e.target.checked)} />
        {t('er.modal.disjoint')}
      </label>
      <label className="flex items-center gap-2 text-sm text-[#cbd5e1] cursor-pointer">
        <input type="checkbox" checked={isTotal} onChange={(e) => setIsTotal(e.target.checked)} />
        {t('er.modal.totalSpecialization')}
      </label>
    </ErModalShell>
  );
}
