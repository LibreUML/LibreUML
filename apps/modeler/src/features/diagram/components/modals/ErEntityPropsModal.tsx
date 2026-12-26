import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useEditingEntity } from '../../../../store/useEditingEntity';
import type { IRErEntity } from '../../../../core/domain/vfs/vfs.types';
import ErAttributesEditor from '../shared/ErAttributesEditor';
import type { ErAttrRow } from '../shared/erAttrRows';
import ErModalShell from './erModalShell';
import { inputsFromRows, rowsFromOwner } from './erModalHelpers';
import { saveErElementProps } from '../../hooks/controllers/erCommands';
import { applySetErAttributes, applyUpdateErEntity } from '../../../../store/erModelOps';

export default function ErEntityPropsModal() {
  const { t } = useTranslation();
  const { isOpen, editingId, closeModals, getEntity, getModel, activeTabId } = useEditingEntity<IRErEntity>(
    'er-entity-props',
    (model, id) => model?.erEntities?.[id] ?? null,
  );
  const [name, setName] = useState('');
  const [isWeak, setIsWeak] = useState(false);
  const [rows, setRows] = useState<ErAttrRow[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    const entity = getEntity();
    if (!entity) return;
    setName(entity.name);
    setIsWeak(!!entity.isWeak);
    setRows(rowsFromOwner(getModel(), entity.attributeIds));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingId]);

  if (!isOpen || !editingId) return null;

  const save = () => {
    if (activeTabId) {
      saveErElementProps(activeTabId, 'Edit Entity', (model, genId) => {
        applyUpdateErEntity(model, editingId, { name: name.trim() || 'Entity', isWeak: isWeak || undefined });
        applySetErAttributes(model, editingId, inputsFromRows(rows, true, isWeak), genId);
      });
    }
    closeModals();
  };

  return (
    <ErModalShell
      testId="er-entity-props" label={t('er.modal.entity')} accent="#0d9488" onClose={closeModals} onSave={save}
      title={
        <input
          aria-label={t('er.modal.name')} value={name} autoFocus onChange={(e) => setName(e.target.value)}
          className="bg-transparent text-[#e2e8f0] text-base font-semibold focus:outline-none border-b border-transparent focus:border-[#0d9488] transition-colors min-w-0 flex-1"
        />
      }
    >
      <label className="flex items-center gap-2 text-sm text-[#cbd5e1] cursor-pointer">
        <input type="checkbox" checked={isWeak} onChange={(e) => setIsWeak(e.target.checked)} />
        {t('er.modal.weakEntity')}
      </label>
      <ErAttributesEditor rows={rows} onChange={setRows} showPartialKey={isWeak} />
    </ErModalShell>
  );
}
