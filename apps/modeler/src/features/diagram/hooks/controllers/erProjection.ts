/**
 * erProjection.ts — the model→view projection for ER diagrams (plan C4/C5).
 *
 * Both notations draw the SAME ViewNodes and ViewEdges; only the render and
 * the visibility differ. These pure helpers compute that difference:
 *   - `buildErRows`           flattened attribute rows (crow's foot tables)
 *   - `decorateErEdges`       glyph / cardinality text / double line per notation
 *   - `buildErAttributeLinks` derived owner–oval connectors (Chen, never stored)
 */
import type {
  DiagramView,
  ErCardinality,
  ErNotation,
  SemanticModel,
} from '../../../../core/domain/vfs/vfs.types';
import { DEFAULT_ER_NOTATION } from '../../../../core/domain/vfs/vfs.types';
import {
  chenLabelFor,
  crowsFootGlyphFor,
  formatErCardinality,
  isStandardCrowsFoot,
  isTotalParticipation,
  type ChenCardinalityStyle,
} from '../../../../core/domain/er/erCardinality';
import type { ErRowVM } from '../../../../adapters/view-models/node.view-model';
import type { VFSCanvasEdge } from '../useVFSCanvasController';

export function notationOf(view: DiagramView): ErNotation {
  return view.erNotation ?? DEFAULT_ER_NOTATION;
}

export function chenStyleOf(view: DiagramView): ChenCardinalityStyle {
  return view.erChenCardinalityStyle ?? 'MINMAX';
}

/** Attribute rows of an owner, composites flattened with increasing depth. */
export function buildErRows(
  model: SemanticModel,
  attributeIds: readonly string[] | undefined,
  depth = 0,
  seen: Set<string> = new Set(),
): ErRowVM[] {
  const rows: ErRowVM[] = [];
  for (const id of attributeIds ?? []) {
    const a = model.erAttributes?.[id];
    if (!a || seen.has(id)) continue;
    seen.add(id);
    rows.push({
      id: a.id,
      label: a.name,
      dataType: a.dataType,
      isKey: !!a.isKey,
      isPartialKey: !!a.isPartialKey,
      isMultivalued: !!a.isMultivalued,
      isDerived: !!a.isDerived,
      depth,
    });
    rows.push(...buildErRows(model, a.attributeIds, depth + 1, seen));
  }
  return rows;
}

function participationsOf(model: SemanticModel, relationshipId: string) {
  return Object.values(model.relations ?? {}).filter(
    (r) => r.kind === 'ER_PARTICIPATION' && r.sourceId === relationshipId && r.erParticipation,
  );
}

/**
 * Sets `data.er` (and the cardinality text) on every ER_PARTICIPATION edge.
 * Edges of other kinds pass through untouched.
 *
 * Crow's foot (binary): the glyph at entity X encodes the OTHER participant's
 * (min,max), so `A ||——R——o< B` reads naturally. N-ary: no glyph, "(min,max)"
 * text of the entity's own participation. Chen: label per the chosen style; the
 * double line for total participation only goes with the RATIO (1/N) style.
 */
export function decorateErEdges(
  edges: VFSCanvasEdge[],
  view: DiagramView,
  model: SemanticModel,
): VFSCanvasEdge[] {
  const notation = notationOf(view);
  const style = chenStyleOf(view);

  return edges.map((edge) => {
    // Inheritance lines: total specialization doubles the supertype line, and
    // Chen marks every subtype line with the subset symbol.
    if (edge.data.kind === 'ER_ISA_SUPER' || edge.data.kind === 'ER_ISA_SUB') {
      const link = model.relations[edge.data.domainId];
      const spec = link ? model.erSpecializations?.[link.sourceId] : undefined;
      const isSuper = edge.data.kind === 'ER_ISA_SUPER';
      return {
        ...edge,
        data: {
          ...edge.data,
          ...(!isSuper && notation === 'CHEN' ? { label: '⊂' } : {}),
          er: { notation, doubleLine: isSuper && !!spec?.isTotal },
        },
      };
    }
    if (edge.data.kind !== 'ER_PARTICIPATION') return edge;
    const rel = model.relations[edge.data.domainId];
    const self = rel?.erParticipation;
    if (!rel || !self) return edge;

    const siblings = participationsOf(model, rel.sourceId);
    const others: ErCardinality[] = siblings
      .filter((s) => s.id !== rel.id)
      .map((s) => s.erParticipation as ErCardinality);
    const role = self.role;

    if (notation === 'CHEN') {
      return {
        ...edge,
        data: {
          ...edge.data,
          targetMultiplicity: chenLabelFor(self, others, style),
          targetRole: role ?? edge.data.targetRole,
          // Elmasri/Navathe: the double line belongs to the 1/N ratio notation;
          // (min,max) already states participation (min ≥ 1), so it never adds it.
          // (Relationships of 3+ ends keep (min,max), so no double line either.)
          er: { notation, doubleLine: style === 'RATIO' && others.length === 1 && isTotalParticipation(self) },
        },
      };
    }

    const binary = others.length === 1;
    const glyphSource = binary ? others[0] : undefined;
    return {
      ...edge,
      data: {
        ...edge.data,
        // Non-standard pairs (e.g. (2,5)) and n-ary relationships keep their numbers as text.
        targetMultiplicity: glyphSource
          ? (isStandardCrowsFoot(glyphSource) ? undefined : formatErCardinality(glyphSource))
          : formatErCardinality(self),
        targetRole: role ?? edge.data.targetRole,
        er: { notation, targetGlyph: glyphSource ? crowsFootGlyphFor(glyphSource) : null },
      },
    };
  });
}

/**
 * Chen only: one derived connector per attribute oval whose ViewNode hangs off
 * a visible owner (`parentPackageId`). Never persisted — no ViewEdge, no
 * IRRelation — so the generic edge filters can neither drop nor delete it.
 */
export function buildErAttributeLinks(view: DiagramView, model: SemanticModel): VFSCanvasEdge[] {
  if (notationOf(view) !== 'CHEN') return [];
  const byId = new Map(view.nodes.map((n) => [n.id, n]));
  const links: VFSCanvasEdge[] = [];
  for (const vn of view.nodes) {
    if (!vn.elementId || !vn.parentPackageId) continue;
    if (!model.erAttributes?.[vn.elementId]) continue;
    const owner = byId.get(vn.parentPackageId);
    if (!owner) continue;
    links.push({
      id: `erlink:${vn.id}`,
      source: owner.id,
      target: vn.id,
      type: 'vfsUmlEdge',
      routingMode: 'straight',
      data: {
        domainId: vn.elementId,
        kind: 'ER_ATTRIBUTE_LINK',
        isHovered: false,
        er: { notation: 'CHEN', derived: true },
      },
    });
  }
  return links;
}
