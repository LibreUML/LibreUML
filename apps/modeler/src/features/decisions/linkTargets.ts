/**
 * Everything a decision can be linked to, with the name it goes by today.
 * Pure: the model and the project's files in, a flat list out.
 */
import type { DecisionLink, DecisionLinkKind } from '../../core/decisions';
import type { SemanticModel, VFSFile, VFSFolder } from '../../core/domain/vfs/vfs.types';

export interface LinkTarget {
  kind: DecisionLinkKind;
  id: string;
  label: string;
  /** What sort of thing it is; an i18n key under `decisions.targetType`. */
  type: string;
}

/** Model collections whose entries have a name a person would recognise. */
const ELEMENT_COLLECTIONS = [
  'archElements', 'archScenarios', 'classes', 'interfaces', 'enums', 'dataTypes', 'actors', 'useCases',
  'domainEntities', 'erEntities', 'erRelationships', 'components', 'nodes', 'artifacts',
  'activities', 'stateMachines', 'stateVertices', 'lifelines', 'packages',
] as const;

export function listLinkTargets(
  model: SemanticModel | null | undefined,
  files: Readonly<Record<string, VFSFile | VFSFolder>> | undefined,
): LinkTarget[] {
  const out: LinkTarget[] = [];
  const names = new Map<string, string>();

  if (model) {
    for (const collection of ELEMENT_COLLECTIONS) {
      const entries = (model[collection] ?? {}) as Record<string, { name?: string }>;
      for (const [id, entry] of Object.entries(entries)) {
        const label = entry.name?.trim();
        if (!label) continue;
        names.set(id, label);
        out.push({ kind: 'element', id, label, type: collection });
      }
    }

    const between = (sourceId: string, targetId: string) => {
      const source = names.get(sourceId);
      const target = names.get(targetId);
      return source && target ? `${source} → ${target}` : null;
    };
    for (const r of Object.values(model.archRelations ?? {})) {
      const ends = between(r.sourceId, r.targetId);
      if (!ends) continue;
      out.push({ kind: 'relation', id: r.id, label: r.label.trim() ? `${ends}: ${r.label.trim()}` : ends, type: 'archRelations' });
    }
    for (const r of Object.values(model.relations ?? {})) {
      const ends = between(r.sourceId, r.targetId);
      if (ends) out.push({ kind: 'relation', id: r.id, label: ends, type: 'relations' });
    }
  }

  for (const node of Object.values(files ?? {})) {
    if (node.type !== 'FILE') continue;
    const file = node as VFSFile;
    if (file.standalone || file.diagramType === 'UNSPECIFIED') continue;
    out.push({ kind: 'diagram', id: file.id, label: file.name, type: 'diagram' });
  }

  return out;
}

export function linkKey(link: Pick<DecisionLink, 'kind' | 'id'>): string {
  return `${link.kind}:${link.id}`;
}

export function targetsByKey(targets: readonly LinkTarget[]): Map<string, LinkTarget> {
  return new Map(targets.map((t) => [linkKey(t), t]));
}
