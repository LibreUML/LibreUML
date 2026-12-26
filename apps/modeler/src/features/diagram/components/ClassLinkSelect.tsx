import { useTranslation } from 'react-i18next';
import type { SemanticModel } from '../../../core/domain/vfs/vfs.types';

/** The value that asks for a new class named after the element. */
export const NEW_CLASS = '__new__';

interface Props {
  model: SemanticModel;
  /** Names the class that would be created. */
  name: string;
  value: string;
  onChange: (value: string) => void;
  className: string;
}

/** Which class stands for an actor or a domain entity: none, one of the model's, or a new one. */
export default function ClassLinkSelect({ model, name, value, onChange, className }: Props) {
  const { t } = useTranslation();
  const classes = Object.values(model.classes).sort((a, b) => a.name.localeCompare(b.name));
  const wanted = name.trim().toLocaleLowerCase();
  // A second class with the same name would only split the thing in two again.
  const canCreate = !!wanted && !classes.some((c) => c.name.trim().toLocaleLowerCase() === wanted);

  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={t('classLink.label')}
      title={t('classLink.hint')}
      className={className}
    >
      <option value="">{t('classLink.none')}</option>
      {classes.map((c) => (
        <option key={c.id} value={c.id}>{c.name}</option>
      ))}
      {canCreate && <option value={NEW_CLASS}>{t('classLink.create', { name: name.trim() })}</option>}
    </select>
  );
}
