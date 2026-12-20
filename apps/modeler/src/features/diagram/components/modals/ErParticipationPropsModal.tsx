import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useEditingEntity } from '../../../../store/useEditingEntity';
import type { ErCardinality, IRRelation } from '../../../../core/domain/vfs/vfs.types';
import { formatErCardinality, isTotalParticipation } from '../../../../core/domain/er/erCardinality';
import ErCardinalityFields from '../shared/ErCardinalityFields';
import ErModalShell from './erModalShell';

export default function ErParticipationPropsModal() {
  const { t } = useTranslation();
  const { isOpen, editingId, closeModals, getEntity, getOps, getModel } = useEditingEntity<IRRelation>(
    'er-participation-props',
    (model, id) => {
      const r = model?.relations?.[id];
      return r?.kind === 'ER_PARTICIPATION' ? r : null;
    },
  );
  const [cardinality, setCardinality] = useState<ErCardinality>({ min: 0, max: null });
  const [role, setRole] = useState('');
  const [valid, setValid] = useState(true);

  useEffect(() => {
    if (!isOpen) return;
    const rel = getEntity();
    if (!rel) return;
    setCardinality(rel.erParticipation ? { min: rel.erParticipation.min, max: rel.erParticipation.max } : { min: 0, max: null });
    setRole(rel.erParticipation?.role ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingId]);

  if (!isOpen || !editingId) return null;
  const rel = getEntity();
  const model = getModel();
  const entityName = rel ? model?.erEntities?.[rel.targetId]?.name ?? '?' : '?';
  const relName = rel ? model?.erRelationships?.[rel.sourceId]?.name ?? '?' : '?';

  const save = () => {
    getOps().setErParticipation(editingId, { cardinality, role: role.trim() || undefined });
    closeModals();
  };

  return (
    <ErModalShell
      testId="er-participation-props" label={t('er.modal.participation')} accent="#7c3aed" onClose={closeModals} onSave={save} saveDisabled={!valid}
      title={<span className="text-[#e2e8f0] text-base font-semibold truncate">{entityName} — {relName}</span>}
    >
      <ErCardinalityFields value={cardinality} onChange={setCardinality} onValidityChange={setValid} />
      <p className="text-xs text-[#64748b]">
        {formatErCardinality(cardinality)} · {isTotalParticipation(cardinality) ? t('er.modal.total') : t('er.modal.partial')}
      </p>
      <div>
        <label className="block text-xs font-semibold uppercase tracking-wide text-[#94a3b8] mb-1.5">{t('er.modal.role')}</label>
        <input
          aria-label={t('er.modal.role')} value={role} onChange={(e) => setRole(e.target.value)}
          className="w-full px-2.5 py-1.5 bg-[#0f1419] border border-[#2a3358] rounded text-[#e2e8f0] text-sm focus:outline-none focus:border-[#7c3aed]"
        />
      </div>
    </ErModalShell>
  );
}
