import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useEditingEntity } from '../../../../store/useEditingEntity';
import type { ErCardinality, IRErRelationship } from '../../../../core/domain/vfs/vfs.types';
import {
  applySetErAttributes,
  applyUpdateErParticipation,
  applyUpdateErRelationship,
  getErParticipations,
} from '../../../../store/erModelOps';
import ErAttributesEditor from '../shared/ErAttributesEditor';
import type { ErAttrRow } from '../shared/erAttrRows';
import ErCardinalityFields from '../shared/ErCardinalityFields';
import ErModalShell from './erModalShell';
import { inputsFromRows, rowsFromOwner } from './erModalHelpers';
import { saveErElementProps } from '../../hooks/controllers/erCommands';

interface PartRow {
  id: string;
  entityName: string;
  role: string;
  cardinality: ErCardinality;
}

export default function ErRelationshipPropsModal() {
  const { t } = useTranslation();
  const { isOpen, editingId, closeModals, getEntity, getModel, activeTabId } = useEditingEntity<IRErRelationship>(
    'er-relationship-props',
    (model, id) => model?.erRelationships?.[id] ?? null,
  );
  const [name, setName] = useState('');
  const [isIdentifying, setIsIdentifying] = useState(false);
  const [parts, setParts] = useState<PartRow[]>([]);
  const [rows, setRows] = useState<ErAttrRow[]>([]);
  const [invalidParts, setInvalidParts] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (!isOpen || !editingId) return;
    const rel = getEntity();
    const model = getModel();
    if (!rel || !model) return;
    setName(rel.name);
    setIsIdentifying(!!rel.isIdentifying);
    setRows(rowsFromOwner(model, rel.attributeIds));
    setParts(
      getErParticipations(model, editingId).map((p) => ({
        id: p.id,
        entityName: model.erEntities?.[p.targetId]?.name ?? '?',
        role: p.erParticipation?.role ?? '',
        cardinality: p.erParticipation
          ? { min: p.erParticipation.min, max: p.erParticipation.max }
          : { min: 0, max: null },
      })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingId]);

  if (!isOpen || !editingId) return null;

  const patchPart = (id: string, p: Partial<PartRow>) =>
    setParts((cur) => cur.map((x) => (x.id === id ? { ...x, ...p } : x)));

  const save = () => {
    if (activeTabId) {
      saveErElementProps(activeTabId, 'Edit Relationship', (model, genId) => {
        applyUpdateErRelationship(model, editingId, { name: name.trim() || 'Relationship', isIdentifying: isIdentifying || undefined });
        for (const p of parts) {
          applyUpdateErParticipation(model, p.id, { cardinality: p.cardinality, role: p.role.trim() || undefined });
        }
        applySetErAttributes(model, editingId, inputsFromRows(rows, false), genId);
      });
    }
    closeModals();
  };

  return (
    <ErModalShell
      testId="er-relationship-props" label={t('er.modal.relationship')} accent="#7c3aed" onClose={closeModals} onSave={save} saveDisabled={parts.some((p) => invalidParts.has(p.id))}
      title={
        <input
          aria-label={t('er.modal.name')} value={name} autoFocus onChange={(e) => setName(e.target.value)}
          className="bg-transparent text-[#e2e8f0] text-base font-semibold focus:outline-none border-b border-transparent focus:border-[#7c3aed] transition-colors min-w-0 flex-1"
        />
      }
    >
      <label className="flex items-center gap-2 text-sm text-[#cbd5e1] cursor-pointer">
        <input type="checkbox" checked={isIdentifying} onChange={(e) => setIsIdentifying(e.target.checked)} />
        {t('er.modal.identifying')}
      </label>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wide text-[#94a3b8] mb-2">
          {t('er.modal.participants')}
        </label>
        {parts.length === 0 && <p className="text-xs text-[#64748b]">{t('er.modal.noParticipants')}</p>}
        <div className="space-y-2">
          {parts.map((p) => (
            <div key={p.id} className="rounded border border-[#2a3358] p-2 space-y-1.5" data-testid="er-part-row">
              <div className="flex items-center gap-2">
                <span className="text-sm text-[#e2e8f0] font-medium truncate flex-1">{p.entityName}</span>
                <input
                  aria-label={t('er.modal.role')} value={p.role} placeholder={t('er.modal.role')}
                  onChange={(e) => patchPart(p.id, { role: e.target.value })}
                  className="w-28 px-2 py-1 bg-[#0f1419] border border-[#2a3358] rounded text-[#e2e8f0] text-sm focus:outline-none focus:border-[#7c3aed]"
                />
              </div>
              <ErCardinalityFields
                compact value={p.cardinality} onChange={(c) => patchPart(p.id, { cardinality: c })}
                onValidityChange={(ok) => setInvalidParts((cur) => {
                  const next = new Set(cur);
                  if (ok) next.delete(p.id); else next.add(p.id);
                  return next;
                })}
              />
            </div>
          ))}
        </div>
      </div>

      <ErAttributesEditor rows={rows} onChange={setRows} allowKey={false} showPartialKey={false} />
    </ErModalShell>
  );
}
