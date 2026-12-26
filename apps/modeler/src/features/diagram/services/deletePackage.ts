/**
 * Deletes a package from the model and from the diagrams that draw it, as one
 * undo step. Its classifiers either go with it or stay without a package.
 */
import { clearArchTraces } from '../../../store/archTraceOps';
import { useModelStore } from '../../../store/model.store';
import { undoTransaction } from '../../../core/undo/undoBridge';
import type { SemanticModel, ViewNode } from '../../../core/domain/vfs/vfs.types';
import { isDiagramView } from '../hooks/useVFSCanvasController';
import { draftFile } from '../../../store/draftFile';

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
        mutate: (draft) => {
          const file = draftFile(draft, fileId);
          if (!file) return;

          const local = file.localModel;
          if (local) {
            if (packageId) delete local.packages[packageId];
            if (local.packageNames) {
              local.packageNames = local.packageNames.filter(
                (n: string) => n !== packageName && !n.startsWith(`${packageName}.`)
              );
            }
            if (deleteClasses) {
              affected.forEach((el) => {
                delete local.classes?.[el.id];
                delete local.interfaces?.[el.id];
                delete local.enums?.[el.id];
                clearArchTraces(local, el.id);
              });
              for (const rid of deletedRelationIds) {
                if (local.relations) delete local.relations[rid];
              }
            } else {
              affected.forEach((el) => {
                const rec = local.classes?.[el.id]
                  ?? local.interfaces?.[el.id]
                  ?? local.enums?.[el.id];
                if (rec) { rec.packageName = undefined; rec.packageId = undefined; }
              });
            }
            local.updatedAt = Date.now();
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
          mutate: (draft) => {
            const model = draft.model;
            if (!model) return;
            if (packageId) delete model.packages[packageId];
            if (model.packageNames) {
              model.packageNames = model.packageNames.filter(
                (n: string) => n !== packageName && !n.startsWith(`${packageName}.`)
              );
            }
            if (deleteClasses) {
              affected.forEach((el) => {
                delete model.classes[el.id];
                delete model.interfaces[el.id];
                delete model.enums[el.id];
                clearArchTraces(model, el.id);
              });
              for (const rid of deletedRelationIds) {
                delete model.relations[rid];
              }
            } else {
              affected.forEach((el) => {
                const rec = model.classes[el.id]
                  ?? model.interfaces[el.id]
                  ?? model.enums[el.id];
                if (rec) { rec.packageName = undefined; rec.packageId = undefined; }
              });
            }
            model.updatedAt = Date.now();
          },
        },
        {
          store: 'vfs',
          mutate: (draft) => {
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
