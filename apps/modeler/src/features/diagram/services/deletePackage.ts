/**
 * Deletes a package, with the packages inside it, from the model and from the
 * diagrams that draw it, as one undo step. Its classifiers either go with it or
 * stay without a package.
 */
import { membersWithin } from '../../../core/domain/vfs/packages';
import { modelOfFile } from '../../../store/editDiagram';
import { useModelStore } from '../../../store/model.store';
import { useVFSStore } from '../../../store/project-vfs.store';
import { deleteElements } from '../actions/deleteElement';

export interface DeletePackageInput {
  /** The file the request came from, whose model it is when standalone; omit for the project's. */
  fileId?: string;
  packageId: string;
  deleteClasses: boolean;
}

/** Returns false when there is no such package. */
export function deletePackage({ fileId, packageId, deleteClasses }: DeletePackageInput): boolean {
  const model = fileId ? modelOfFile(fileId) : useModelStore.getState().model;
  const own = model?.packages[packageId];
  if (!model || !own) return false;
  const members = deleteClasses ? membersWithin(model, own.name).map((m) => m.id) : [];
  const file = useVFSStore.getState().project?.nodes[fileId ?? ''];
  const standalone = file?.type === 'FILE' && file.standalone === true;
  return deleteElements([...members, packageId], `Delete Package: ${own.name}`, standalone ? fileId : undefined);
}
