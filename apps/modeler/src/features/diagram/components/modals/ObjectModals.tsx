/** The properties of an object: its name, its class and the value of each slot. */
import { useTranslation } from 'react-i18next';
import type { IRObjectInstance } from '../../../../core/domain/vfs/vfs.types';
import { slotAttributes } from '../../../../store/objectModelOps';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import PropsModalShell, { SelectField, TextField } from '../shared/PropsModalShell';
import { TITLE_INPUT, editorFor, useDraft, type FormProps } from '../shared/elementEditor';

/** The model the object being edited belongs to: the file's own, or the project's. */
function useOwningModel() {
  const tabId = useWorkspaceStore((s) => s.activeTabId);
  const local = useVFSStore((s) => {
    const file = tabId ? s.project?.nodes[tabId] : undefined;
    return file?.type === 'FILE' && file.standalone ? file.localModel : undefined;
  });
  const shared = useModelStore((s) => s.model);
  return local ?? shared;
}

function ObjectForm({ element, id, editing: { closeModals, getOps } }: FormProps<IRObjectInstance>) {
  const { t } = useTranslation();
  const model = useOwningModel();
  const [draft, set] = useDraft(() => ({ name: element.name, classifierId: element.classifierId ?? '', slots: element.slots }));
  if (!model) return null;

  const classes = Object.values(model.classes)
    .filter((c) => !c.isAbstract || c.id === element.classifierId)
    .sort((a, b) => a.name.localeCompare(b.name));
  const attributes = slotAttributes(model, draft.classifierId || undefined);

  const save = () => {
    getOps().updateObject(id, { name: draft.name.trim(), classifierId: draft.classifierId || null, slots: draft.slots });
    closeModals();
  };

  return (
    <PropsModalShell
      testId="object-props" kicker={t('object.kicker')} onClose={closeModals} onSave={save}
      title={<input className={TITLE_INPUT} aria-label={t('object.name')} placeholder={t('object.anonymous')} autoFocus value={draft.name} onChange={(e) => set({ name: e.target.value })} />}
    >
      <SelectField
        label={t('object.classifier')}
        value={draft.classifierId}
        onChange={(classifierId) => set({ classifierId })}
        options={[{ value: '', label: t('object.noClassifier') }, ...classes.map((c) => ({ value: c.id, label: c.name }))]}
      />
      {attributes.map((attribute) => (
        <TextField
          key={attribute.id}
          label={`${attribute.name} : ${attribute.type}`}
          placeholder={t('object.noValue')}
          value={draft.slots[attribute.id] ?? ''}
          onChange={(value) => set({ slots: { ...draft.slots, [attribute.id]: value } })}
        />
      ))}
      {attributes.length === 0 && <p className="text-xs text-[#64748b]">{t('object.noSlots')}</p>}
    </PropsModalShell>
  );
}

const ObjectPropsModal = editorFor<IRObjectInstance>('object-props', (m, id) => m?.objectInstances?.[id] ?? null, ObjectForm);

export default function ObjectModals() {
  return <ObjectPropsModal />;
}
