import { standaloneModelOps } from '../../../../store/standaloneModelOps';
import { useUiStore } from '../../../../store/uiStore';
import { useModelStore } from '../../../../store/model.store';
import type {
  IRErAttribute,
  IRErEntity,
  IRErRelationship,
  IRErSpecialization,
  SemanticModel,
  ViewNode,
} from '../../../../core/domain/vfs/vfs.types';
import type {
  ErAttributeViewModel,
  ErEntityViewModel,
  ErRelationshipViewModel,
  ErSpecializationViewModel,
} from '../../../../adapters/view-models/node.view-model';
import {
  resolveSemanticElement,
  getAbsolutePosition,
  makeNoteNode,
  type NodeBuilderContext,
} from './sharedNodeBuilders';
import { buildErRows, notationOf } from './erProjection';

/**
 * An oval is drawn only if its chain of parents ends on an entity or a
 * relationship that is still on the diagram (a sub-attribute must not survive
 * the removal of the composite's owner).
 */
function isAnchoredOval(vn: ViewNode, byId: Map<string, ViewNode>, model: SemanticModel): boolean {
  const seen = new Set<string>([vn.id]);
  let parentId = vn.parentPackageId;
  while (parentId) {
    const parent = byId.get(parentId);
    if (!parent || seen.has(parent.id)) return false;
    seen.add(parent.id);
    if (!model.erAttributes?.[parent.elementId]) {
      return !!(model.erEntities?.[parent.elementId] || model.erRelationships?.[parent.elementId]);
    }
    parentId = parent.parentPackageId;
  }
  return false;
}

/**
 * Builds the canvas nodes of an ER diagram. Notation only changes what is
 * emitted and how it is drawn: in crow's foot the attribute ViewNodes are
 * skipped (they appear as table rows); in Chen an attribute oval is emitted
 * only when its owner is on the diagram and it hangs off it.
 */
export function buildErDiagramNodes(ctx: NodeBuilderContext) {
  const { diagramView, model, isStandalone, activeTabId, handleNoteUpdate } = ctx;
  const notation = notationOf(diagramView);
  const byId = new Map(diagramView.nodes.map((n) => [n.id, n]));

  const ops = () =>
    isStandalone && activeTabId ? standaloneModelOps(activeTabId) : useModelStore.getState();

  const out: Array<{
    id: string; type: string; position: { x: number; y: number }; data: unknown; domainId: string;
  }> = [];
  const nodeOf = (vn: ViewNode, type: string, data: unknown) => ({
    id: vn.id,
    type,
    position: getAbsolutePosition(vn, diagramView.nodes),
    data,
    domainId: vn.elementId,
  });
  const style = (vn: ViewNode) => ({
    colorOverride: vn.color,
    borderWidthOverride: vn.borderWidth,
    borderStyleOverride: vn.borderStyle,
    fontFamilyOverride: vn.fontFamily,
    fontSizeOverride: vn.fontSize,
  });

  for (const vn of diagramView.nodes) {
    const { element, kind } = resolveSemanticElement(model, vn.elementId);

    if (kind === 'NOTE') {
      out.push(makeNoteNode(vn, handleNoteUpdate, diagramView.nodes) as never);
      continue;
    }

    if (kind === 'ER_ENTITY') {
      const e = element as IRErEntity;
      const vm: ErEntityViewModel = {
        __brand: 'erEntity', id: vn.id, domainId: vn.elementId, name: e.name, notation,
        isWeak: !!e.isWeak, rows: buildErRows(model, e.attributeIds), ...style(vn),
        onRename: (name) => ops().updateErEntity(vn.elementId, { name }),
        onOpenProps: () => useUiStore.getState().openErEntityProps(vn.elementId),
      };
      out.push(nodeOf(vn, 'umlErEntity', vm));
    } else if (kind === 'ER_RELATIONSHIP') {
      const r = element as IRErRelationship;
      const participantCount = Object.values(model.relations ?? {}).filter(
        (x) => x.kind === 'ER_PARTICIPATION' && x.sourceId === r.id,
      ).length;
      const vm: ErRelationshipViewModel = {
        __brand: 'erRelationship', id: vn.id, domainId: vn.elementId, name: r.name, notation,
        isIdentifying: !!r.isIdentifying,
        rows: notation === 'CROWS_FOOT' ? buildErRows(model, r.attributeIds) : [],
        participantCount, ...style(vn),
        onRename: (name) => ops().updateErRelationship(vn.elementId, { name }),
        onOpenProps: () => useUiStore.getState().openErRelationshipProps(vn.elementId),
      };
      out.push(nodeOf(vn, 'umlErRelationship', vm));
    } else if (kind === 'ER_ATTRIBUTE') {
      if (notation !== 'CHEN') continue;
      if (!isAnchoredOval(vn, byId, model)) continue; // orphan oval: hidden until reconciled
      const a = element as IRErAttribute;
      const vm: ErAttributeViewModel = {
        __brand: 'erAttribute', id: vn.id, domainId: vn.elementId, name: a.name,
        isKey: !!a.isKey, isPartialKey: !!a.isPartialKey,
        isMultivalued: !!a.isMultivalued, isDerived: !!a.isDerived, ...style(vn),
        onRename: (name) => ops().updateErAttribute(vn.elementId, { name }),
      };
      out.push(nodeOf(vn, 'umlErAttribute', vm));
    } else if (kind === 'ER_SPECIALIZATION') {
      const s = element as IRErSpecialization;
      const vm: ErSpecializationViewModel = {
        __brand: 'erSpecialization', id: vn.id, domainId: vn.elementId,
        isDisjoint: s.isDisjoint, isTotal: s.isTotal, ...style(vn),
        onOpenProps: () => useUiStore.getState().openErSpecializationProps(vn.elementId),
      };
      out.push(nodeOf(vn, 'umlErSpecialization', vm));
    }
    // UNKNOWN: dropped (the Problems panel reports orphan elements).
  }

  return out;
}
