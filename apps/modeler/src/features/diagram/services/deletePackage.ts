/**
 * Deletes a package from the model and from the diagrams that draw it, as one
 * undo step. Its classifiers either go with it or stay without a package.
 */
import { clearArchTraces } from '../../../store/archTraceOps';
import { useModelStore } from '../../../store/model.store';
import { undoTransaction } from '../../../core/undo/undoBridge';
import type { SemanticModel, ViewNode } from '../../../core/domain/vfs/vfs.types';
import { isDiagramView } from '../hooks/useVFSCanvasController';

export interface DeletePackageInput {
  /** The file the request came from; it owns the model when standalone. */
  fileId: string;
  isStandalone: boolean;
  localModel: SemanticModel | null | undefined;
  /** Absent for a package that only exists as a name. */
  packageId?: string;
  packageName: string;
  deleteClasses: boolean;
}

/** Returns false when there is no model to delete from. */
export function deletePackage({
  fileId, isStandalone, localModel, packageId, packageName, deleteClasses,
}: DeletePackageInput): boolean {
  const activeModel = isStandalone ? localModel : useModelStore.getState().model;
  if (!activeModel) return false;

  const allEls = [
    ...Object.values(activeModel.classes),
    ...Object.values(activeModel.interfaces),
    ...Object.values(activeModel.enums),
  ];
  const affected = allEls.filter(
    (el) => el.packageName === packageName || el.packageName?.startsWith(`${packageName}.`)
  );

  const deletedRelationIds = new Set<string>();
  if (deleteClasses && activeModel.relations) {
    const affectedIds = new Set(affected.map((el) => el.id));
    for (const [rid, rel] of Object.entries(activeModel.relations)) {
      if (affectedIds.has(rel.sourceId) || affectedIds.has(rel.targetId)) {
        deletedRelationIds.add(rid);
      }
    }
  }

  if (isStandalone) {
    undoTransaction({
      label: `Delete Package: ${packageName}`,
      scope: fileId,
      mutations: [{
        store: 'vfs',
        mutate: (draft: any) => {
          const file = draft.project?.nodes[fileId];
          if (!file || file.type !== 'FILE') return;

          if (file.localModel) {
            if (packageId) delete file.localModel.packages[packageId];
            if (file.localModel.packageNames) {
              file.localModel.packageNames = file.localModel.packageNames.filter(
                (n: string) => n !== packageName && !n.startsWith(`${packageName}.`)
              );
            }
            if (deleteClasses) {
              affected.forEach((el) => {
                delete file.localModel.classes?.[el.id];
                delete file.localModel.interfaces?.[el.id];
                delete file.localModel.enums?.[el.id];
                clearArchTraces(file.localModel, el.id);
              });
              for (const rid of deletedRelationIds) {
                if (file.localModel.relations) delete file.localModel.relations[rid];
              }
            } else {
              affected.forEach((el) => {
                const rec = file.localModel.classes?.[el.id]
                  ?? file.localModel.interfaces?.[el.id]
                  ?? file.localModel.enums?.[el.id];
                if (rec) { rec.packageName = undefined; rec.packageId = undefined; }
              });
            }
            file.localModel.updatedAt = Date.now();
          }

          if (isDiagramView(file.content)) {
            const pkgVN = file.content.nodes.find((vn: ViewNode) => vn.elementId === packageId);
            if (pkgVN) {
              file.content.nodes = file.content.nodes
                .map((vn: ViewNode) =>
                  vn.parentPackageId === pkgVN.id ? { ...vn, parentPackageId: null } : vn
                )
                .filter((vn: ViewNode) => vn.elementId !== packageId);
            }
            if (deleteClasses) {
              const deletedIds = new Set(affected.map((el) => el.id));
              file.content.nodes = file.content.nodes.filter((vn: ViewNode) => !deletedIds.has(vn.elementId));
              file.content.edges = file.content.edges.filter((ve: any) => !deletedRelationIds.has(ve.relationId));
            }
          }
        },
      }],
    });
  } else {
    undoTransaction({
      label: `Delete Package: ${packageName}`,
      scope: 'global',
      mutations: [
        {
          store: 'model',
          mutate: (draft: any) => {
            if (!draft.model) return;
            if (packageId) delete draft.model.packages[packageId];
            if (draft.model.packageNames) {
              draft.model.packageNames = draft.model.packageNames.filter(
                (n: string) => n !== packageName && !n.startsWith(`${packageName}.`)
              );
            }
            if (deleteClasses) {
              affected.forEach((el) => {
                delete draft.model.classes[el.id];
                delete draft.model.interfaces[el.id];
                delete draft.model.enums[el.id];
                clearArchTraces(draft.model, el.id);
              });
              for (const rid of deletedRelationIds) {
                delete draft.model.relations[rid];
              }
            } else {
              affected.forEach((el) => {
                const rec = draft.model.classes[el.id]
                  ?? draft.model.interfaces[el.id]
                  ?? draft.model.enums[el.id];
                if (rec) { rec.packageName = undefined; rec.packageId = undefined; }
              });
            }
            draft.model.updatedAt = Date.now();
          },
        },
        {
          store: 'vfs',
          mutate: (draft: any) => {
            if (!draft.project) return;
            const deletedElementIds = new Set(deleteClasses ? affected.map((el) => el.id) : []);
            for (const fileNode of Object.values(draft.project.nodes as Record<string, any>)) {
              if (fileNode.type !== 'FILE' || !isDiagramView(fileNode.content)) continue;
              const pkgVN = fileNode.content.nodes.find((vn: ViewNode) => vn.elementId === packageId);
              if (pkgVN) {
                fileNode.content.nodes = fileNode.content.nodes
                  .map((vn: ViewNode) =>
                    vn.parentPackageId === pkgVN.id ? { ...vn, parentPackageId: null } : vn
                  )
                  .filter((vn: ViewNode) => vn.elementId !== packageId);
              }
              if (deleteClasses && deletedElementIds.size > 0) {
                fileNode.content.nodes = fileNode.content.nodes.filter(
                  (vn: ViewNode) => !deletedElementIds.has(vn.elementId)
                );
                fileNode.content.edges = fileNode.content.edges.filter(
                  (ve: any) => !deletedRelationIds.has(ve.relationId)
                );
              }
            }
          },
        },
      ],
    });
  }
  return true;
}
