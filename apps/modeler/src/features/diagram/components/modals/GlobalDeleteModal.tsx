import { createPortal } from "react-dom";
import { TriangleAlert, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useUiStore } from "../../../../store/uiStore";
import { useModelStore } from "../../../../store/model.store";
import { useToastStore } from "../../../../store/toast.store";
import type {
  IRClass,
  IRInterface,
  IREnum,
  IRActor,
  IRUseCase,
  IRDomainEntity,
  IRStateVertex,
  IRNode,
  IRArtifact,
  IRComponent,
  IRObjectInstance,
  SemanticModel,
} from "../../../../core/domain/vfs/vfs.types";
import { deleteElement } from "../../actions/deleteElement";

// ─── Element resolution (shared with SSoTElementEditorModal) ─────────────────

type EditableElement =
  | { kind: "CLASS"; data: IRClass }
  | { kind: "INTERFACE"; data: IRInterface }
  | { kind: "ENUM"; data: IREnum }
  | { kind: "ACTOR"; data: IRActor }
  | { kind: "USECASE"; data: IRUseCase }
  | { kind: "DOMAIN_ENTITY"; data: IRDomainEntity }
  | { kind: "STATE"; data: IRStateVertex }
  | { kind: "DEPLOYMENT_NODE"; data: IRNode }
  | { kind: "ARTIFACT"; data: IRArtifact }
  | { kind: "COMPONENT"; data: IRComponent }
  | { kind: "OBJECT_INSTANCE"; data: IRObjectInstance };

function resolveElement(model: SemanticModel, id: string): EditableElement | null {
  if (model.classes[id]) return { kind: "CLASS", data: model.classes[id] };
  if (model.interfaces[id]) return { kind: "INTERFACE", data: model.interfaces[id] };
  if (model.enums[id]) return { kind: "ENUM", data: model.enums[id] };
  if (model.actors?.[id]) return { kind: "ACTOR", data: model.actors[id] };
  if (model.useCases?.[id]) return { kind: "USECASE", data: model.useCases[id] };
  if (model.domainEntities?.[id]) return { kind: "DOMAIN_ENTITY", data: model.domainEntities[id] };
  if (model.stateVertices?.[id]) return { kind: "STATE", data: model.stateVertices[id] };
  if (model.nodes?.[id]) return { kind: "DEPLOYMENT_NODE", data: model.nodes[id] };
  if (model.artifacts?.[id]) return { kind: "ARTIFACT", data: model.artifacts[id] };
  if (model.components?.[id]) return { kind: "COMPONENT", data: model.components[id] };
  if (model.objectInstances?.[id]) return { kind: "OBJECT_INSTANCE", data: model.objectInstances[id] };
  return null;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function GlobalDeleteModal() {
  const { t } = useTranslation();
  const { activeModal, editingId, closeModals } = useUiStore();
  const model = useModelStore((s) => s.model);
  const showToast = useToastStore((s) => s.show);

  const isOpen = activeModal === "global-delete" && !!editingId;

  if (!isOpen || !editingId || !model) return null;

  const element = resolveElement(model, editingId);
  if (!element) return null;

  const kindLabel = t(
    element.kind === "CLASS" && element.data.isAbstract
      ? "globalDeleteModal.kind.ABSTRACT"
      : `globalDeleteModal.kind.${element.kind}`,
  );

  // ── Cascade deletion ───────────────────────────────────────────────────────

  const handleConfirm = () => {
    const name = deleteElement(editingId);
    if (name !== null) showToast(t('toast.deletedFromProject', { name }));
    closeModals();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Enter belongs to the focused button: on Cancel it cancels.
    if (e.key === "Escape") closeModals();
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/70 backdrop-blur-sm"
      onClick={closeModals}
    >
      <div
        className="bg-[#0d1117] border border-red-900/50 rounded-xl shadow-2xl w-[440px] text-slate-200"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-red-900/30">
          <div className="flex items-center gap-2.5">
            <TriangleAlert className="w-4 h-4 text-red-400 shrink-0" />
            <h2 className="text-sm font-semibold text-red-300">{t('globalDeleteModal.title')}</h2>
          </div>
          <button
            onClick={closeModals}
            className="p-1 rounded text-slate-500 hover:text-slate-300 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-5 space-y-3">
          <p className="text-sm text-slate-300 leading-relaxed">
            {t('globalDeleteModal.message', { name: element.data.name, type: kindLabel })}
          </p>
          <p className="text-sm text-slate-400 leading-relaxed">
            {t('globalDeleteModal.allDiagrams')}
          </p>
          <div className="flex items-start gap-2 bg-red-950/30 border border-red-900/40 rounded-lg px-3 py-2.5 mt-1">
            <TriangleAlert className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
            <p className="text-xs text-red-300 leading-relaxed">
              {t('globalDeleteModal.canUndo')}
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-red-900/30">
          <button
            autoFocus
            onClick={closeModals}
            className="px-4 py-1.5 text-sm text-slate-400 hover:text-slate-200 transition-colors"
          >
            {t('modals.common.cancel')}
          </button>
          <button
            onClick={handleConfirm}
            className="px-5 py-1.5 text-sm bg-red-700 hover:bg-red-600 text-white rounded-lg font-medium transition-colors"
          >
            {t('globalDeleteModal.deleteFromProject')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
