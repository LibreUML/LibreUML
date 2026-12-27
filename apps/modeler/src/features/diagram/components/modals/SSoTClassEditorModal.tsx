import i18n from 'i18next';
import { useMemo } from "react";
import { useUiStore } from "../../../../store/uiStore";
import { packagePaths } from '../../../../core/domain/vfs/packages';
import { useModelStore } from "../../../../store/model.store";
import { useVFSStore } from "../../../../store/project-vfs.store";
import { useWorkspaceStore } from "../../../../store/workspace.store";
import { useToastStore } from "../../../../store/toast.store";
import { undoTransaction, withUndo } from "../../../../core/undo/undoBridge";
import { computeNewRelations } from "../../utils/autoConnect";
import { isDiagramView } from "../../hooks/useVFSCanvasController";
import ClassEditorModal from "./ClassEditorModal";
import type {
  UmlClassData,
  UmlAttribute,
  UmlMethod,
  UmlEnumLiteral,
  visibility as UmlVisibility,
} from "../../types/diagram.types";
import type {
  Visibility,
  IRAttribute,
  IROperation,
  SemanticModel,
  IRClass,
  IRInterface,
  IREnum,
  VFSFile,
} from "../../../../core/domain/vfs/vfs.types";
import { draftFile } from '../../../../store/draftFile';
import { applyClassifierEdit, type ClassifierEdit } from '../../../../store/classifierEdit';

type ResolvedElement =
  | { kind: "CLASS"; data: IRClass }
  | { kind: "INTERFACE"; data: IRInterface }
  | { kind: "ENUM"; data: IREnum };

function resolveElement(
  model: SemanticModel,
  id: string,
): ResolvedElement | null {
  if (model.classes[id]) return { kind: "CLASS", data: model.classes[id] };
  if (model.interfaces[id])
    return { kind: "INTERFACE", data: model.interfaces[id] };
  if (model.enums[id]) return { kind: "ENUM", data: model.enums[id] };
  return null;
}

function irVisToUml(v: Visibility | undefined): UmlVisibility {
  if (v === "private") return "-";
  if (v === "protected") return "#";
  if (v === "package") return "~";
  return "+";
}

function umlVisToIr(v: UmlVisibility): Visibility {
  if (v === "-") return "private";
  if (v === "#") return "protected";
  if (v === "~") return "package";
  return "public";
}

function toUmlData(model: SemanticModel, element: ResolvedElement): UmlClassData {
  if (element.kind === "CLASS") {
    const attributes: UmlAttribute[] = element.data.attributeIds.flatMap((id) => {
      const a = model.attributes[id];
      if (!a) return [];
      return [{ id: a.id, name: a.name, type: a.type, visibility: irVisToUml(a.visibility), isArray: a.multiplicity === "*" || a.multiplicity === "0..*" }];
    });

    const methods: UmlMethod[] = element.data.operationIds.flatMap((id) => {
      const o = model.operations[id];
      if (!o) return [];
      return [{ id: o.id, name: o.name, returnType: o.returnType ?? "void", visibility: irVisToUml(o.visibility), isStatic: o.isStatic, isAbstract: o.isAbstract, parameters: o.parameters.map((p) => ({ name: p.name, type: p.type })) }];
    });

    return {
      label: element.data.name,
      package: element.data.packageName ?? "",
      attributes,
      methods,
      stereotype: element.data.isAbstract ? "abstract" : "class",
    };
  }

  if (element.kind === "INTERFACE") {
    const attributes: UmlAttribute[] = (element.data.attributeIds ?? []).flatMap((id) => {
      const a = model.attributes[id];
      if (!a) return [];
      return [{ id: a.id, name: a.name, type: a.type, visibility: irVisToUml(a.visibility), isArray: a.multiplicity === "*" || a.multiplicity === "0..*" }];
    });

    const methods: UmlMethod[] = element.data.operationIds.flatMap((id) => {
      const o = model.operations[id];
      if (!o) return [];
      return [{ id: o.id, name: o.name, returnType: o.returnType ?? "void", visibility: irVisToUml(o.visibility), isStatic: o.isStatic, isAbstract: o.isAbstract, parameters: o.parameters.map((p) => ({ name: p.name, type: p.type })) }];
    });

    return {
      label: element.data.name,
      package: element.data.packageName ?? "",
      attributes,
      methods,
      stereotype: "interface",
    };
  }

  // Map IREnumLiterals → UmlEnumLiterals so the EnumLiteralsEditor
  // in ClassEditorModal can display and edit them.
  const literals: UmlEnumLiteral[] = element.data.literals.map((l, i) => ({
    id: `lit-${i}-${l.name}`,
    name: l.name,
    value: l.value,
  }));

  return {
    label: element.data.name,
    package: element.data.packageName ?? "",
    attributes: [],
    methods: [],
    stereotype: "enum",
    literals,
  };
}

function toIrMembers(newData: UmlClassData): {
  attributes: IRAttribute[];
  operations: IROperation[];
} {
  const attributes: IRAttribute[] = newData.attributes.map((a) => ({
    id: a.id,
    kind: "ATTRIBUTE" as const,
    name: a.name,
    type: a.type,
    visibility: umlVisToIr(a.visibility),
    ...(a.isArray ? { multiplicity: "*" } : {}),
  }));

  const operations: IROperation[] = newData.methods.map((m) => ({
    id: m.id,
    kind: "OPERATION" as const,
    name: m.name,
    returnType: m.returnType,
    visibility: umlVisToIr(m.visibility),
    ...(m.isStatic ? { isStatic: true } : {}),
    ...(m.isAbstract ? { isAbstract: true } : {}),
    parameters: m.parameters.map((p) => ({ name: p.name, type: p.type })),
  }));

  return { attributes, operations };
}

const KIND_LABEL = { CLASS: 'Class', INTERFACE: 'Interface', ENUM: 'Enum' } as const;

export default function SSoTClassEditorModal() {
  const { activeModal, editingId, closeModals } = useUiStore();
  const model = useModelStore((s) => s.model);
  const showToast = useToastStore((s) => s.show);

  // Standalone context: resolve active file's isolation status and localModel.
  const activeTabId = useWorkspaceStore((s) => s.activeTabId);
  const isStandalone = useVFSStore((s): boolean => {
    if (!activeTabId || !s.project) return false;
    const node = s.project.nodes[activeTabId];
    if (!node) return false;
    return (node as VFSFile).standalone === true;
  });
  const localModel = useVFSStore((s): SemanticModel | null => {
    if (!activeTabId || !s.project) return null;
    const node = s.project.nodes[activeTabId];
    if (!node) return null;
    return (node as VFSFile).localModel ?? null;
  });

  // Use localModel when active file is standalone; global model otherwise.
  const activeModel = isStandalone ? localModel : model;

  const isOpen = activeModal === "ssot-class-editor" && !!editingId;

  const element = useMemo(() => {
    if (!isOpen || !editingId || !activeModel) return null;
    return resolveElement(activeModel, editingId);
  }, [isOpen, editingId, activeModel]);

  const umlData = useMemo(() => {
    if (!element || !activeModel) return null;
    return toUmlData(activeModel, element);
  }, [element, activeModel]);

  const ssotContext = useMemo(() => {
    if (!activeModel) return { elementNames: [], availableTypeNames: [] };
    const names = [
      ...Object.values(activeModel.classes).map((c) => c.name),
      ...Object.values(activeModel.interfaces).map((i) => i.name),
      ...Object.values(activeModel.enums).map((e) => e.name),
    ];
    return { elementNames: names, availableTypeNames: names, packageNames: packagePaths(activeModel) };
  }, [activeModel]);

  if (!isOpen || !umlData || !editingId || !element) return null;

  const handleSave = (newData: UmlClassData) => {
    if (!activeModel) return;

    const edit: ClassifierEdit = {
      ...toIrMembers(newData),
      name: newData.label,
      packageName: newData.package || undefined,
      literals: (newData.literals ?? []).map((l) => ({
        name: l.name,
        ...(l.value !== undefined && l.value !== '' ? { value: l.value } : {}),
      })),
    };
    const label = `Edit ${KIND_LABEL[element.kind]}: ${element.data.name}`;

    if (isStandalone && activeTabId) {
      // autoConnectByAttributeType is skipped: it reads and writes the project model.
      withUndo('vfs', label, activeTabId, (draft) => {
        const node = draftFile(draft, activeTabId);
        if (!node?.localModel || !draft.project) return;
        applyClassifierEdit(node.localModel, editingId, edit);
        // The autosave and the cloud sync watch these two stamps.
        node.updatedAt = Date.now();
        draft.project.updatedAt = node.updatedAt;
      });
    } else {
      if (!model) return;
      // Worked out from the state before the edit, which it then goes in with.
      const newRelations = element.kind === "CLASS" ? computeNewRelations(editingId, edit.attributes) : [];

      undoTransaction({
        label,
        scope: 'global',
        mutations: [
          {
            store: 'model',
            mutate: (draft) => {
              const model = draft.model;
              if (!model) return;
              applyClassifierEdit(model, editingId, edit);
              for (const { relationId, kind, targetElementId } of newRelations) {
                model.relations[relationId] = {
                  id: relationId, kind, sourceId: editingId, targetId: targetElementId,
                };
              }
            },
          },
          {
            store: 'vfs',
            mutate: (draft) => {
              if (!activeTabId || newRelations.length === 0) return;
              const node = draftFile(draft, activeTabId);
              if (!node || !isDiagramView(node.content)) return;
              for (const { viewEdge } of newRelations) {
                node.content.edges.push(viewEdge);
              }
            },
          },
        ],
      });
    }

    showToast(i18n.t('toast.classSaved', { name: newData.label }));
    closeModals();
  };

  return (
    <ClassEditorModal
      key={editingId}
      isOpen={true}
      umlData={umlData}
      onSave={handleSave}
      onClose={closeModals}
      ssotContext={ssotContext}
    />
  );
}
