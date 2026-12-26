import { useTranslation } from 'react-i18next';
import type { SemanticModel } from '../../../core/domain/vfs/vfs.types';

/** The value that asks for a new class named after the actor. */
export const NEW_CLASS = '__new__';

interface Props {
  model: SemanticModel;
  /** Names the class that would be created. */
  actorName: string;
  value: string;
  onChange: (value: string) => void;
  className: string;
}

/** Which class stands for an actor: none, one of the model's, or a new one. */
export default function ActorClassSelect({ model, actorName, value, onChange, className }: Props) {
  const { t } = useTranslation();
  const classes = Object.values(model.classes).sort((a, b) => a.name.localeCompare(b.name));
  const wanted = actorName.trim().toLocaleLowerCase();
  // A second class with the same name would only split the thing in two again.
  const canCreate = !!wanted && !classes.some((c) => c.name.trim().toLocaleLowerCase() === wanted);

  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={t('actor.class.label')}
      title={t('actor.class.hint')}
      className={className}
    >
      <option value="">{t('actor.class.none')}</option>
      {classes.map((c) => (
        <option key={c.id} value={c.id}>{c.name}</option>
      ))}
      {canCreate && <option value={NEW_CLASS}>{t('actor.class.create', { name: actorName.trim() })}</option>}
    </select>
  );
}
