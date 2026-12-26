/** Removes an element from a standalone file, model and canvas, and says so. */
import i18n from '../../../i18n/config';
import { useToastStore } from '../../../store/toast.store';
import { deleteElement } from './deleteElement';

export function deleteStandaloneElement(fileId: string, elementId: string): void {
  const name = deleteElement(elementId, fileId);
  if (name !== null) useToastStore.getState().show(i18n.t('toast.deletedStandalone', { name }));
}
