/** Puts what an XMI file describes into the project. */
import i18n from 'i18next';
import type { IRAttribute, IROperation, ViewNode, ViewEdge } from '../../core/domain/vfs/vfs.types';
import type { IRActor, IRUseCase, IRSystemBoundary, IRRelation } from '../../core/domain/vfs/vfs.types';
import { useModelStore } from '../../store/model.store';
import { useVFSStore } from '../../store/project-vfs.store';
import { useWorkspaceStore } from '../../store/workspace.store';
import { useToastStore } from '../../store/toast.store';
import { XmiImporterService } from '../xmiImporter.service';
import { UseCaseXmiImporter } from '../useCaseXmiImporter';
import { withUndo } from '../../core/undo/undoBridge';
import {
  type OpenMode,
  mapVisibility,
  mapEdgeTypeToRelationKind,
  ensureContext,
  findDiagramsFolderId,
} from './context';

type ParsedClass = ReturnType<typeof XmiImporterService.import>['nodes'][number]['data'];

/** The members of a parsed classifier, as new elements of the model. */
function membersOf(attributes: ParsedClass['attributes'], methods: ParsedClass['methods']) {
  const irAttrs: IRAttribute[] = attributes.map((a) => ({
    id: crypto.randomUUID(),
    kind: 'ATTRIBUTE' as const,
    name: a.name,
    type: a.type,
    visibility: mapVisibility(a.visibility),
    multiplicity: a.isArray ? '0..*' : undefined,
  }));

  const irOps: IROperation[] = methods.map((m) => ({
    id: crypto.randomUUID(),
    kind: 'OPERATION' as const,
    name: m.name,
    returnType: m.returnType || 'void',
    visibility: mapVisibility(m.visibility),
    parameters: m.parameters.map((p) => ({ name: p.name, type: p.type, isArray: p.isArray ?? false })),
    isReturnArray: false,
    isStatic: m.isStatic ?? false,
  }));

  return { irAttrs, irOps };
}

// ─── XMI injection ────────────────────────────────────────────────────────────

/**
 * Parses XMI content and injects the resulting diagram into the VFS + SemanticModel.
 *
 * 'project' mode — requires an active VFS project.
 *   The new diagram file is placed inside the project's "diagrams" folder.
 *
 * 'standalone' mode — auto-creates a minimal project if none is open.
 *   The new diagram file is added at root with isExternal: true.
 *
 * @throws if 'project' mode is requested but no project is loaded.
 */
export async function injectXmiIntoVFS(
  xmiContent: string,
  fileName: string,
  mode: OpenMode,
): Promise<void> {
  ensureContext(mode, fileName);
  const modelStore = useModelStore.getState();

  // ── Detect diagram type and route ─────────────────────────────────────────
  if (UseCaseXmiImporter.isUseCaseDiagram(xmiContent)) {
    return injectUseCaseXmiIntoVFS(xmiContent, fileName, mode);
  }

  // ── Parse XMI ──────────────────────────────────────────────────────────────
  const { nodes, edges } = XmiImporterService.import(xmiContent);

  // ── Map XMI nodes → IR elements ────────────────────────────────────────────
  const idMap = new Map<string, string>();
  const externalFlag = mode === 'standalone' ? { isExternal: true as const } : {};

  for (const node of nodes) {
    const { label, attributes, methods, stereotype } = node.data;

    const { irAttrs, irOps } = membersOf(attributes, methods);

    let elementId: string;

    if (stereotype === 'interface') {
      elementId = modelStore.createInterface({
        name: label,
        operationIds: [],
        visibility: 'public',
        ...externalFlag,
      });
      modelStore.setElementMembers(elementId, [], irOps);
    } else if (stereotype === 'enum') {
      elementId = modelStore.createEnum({
        name: label,
        literals: attributes.map((a) => ({ name: a.name })),
        visibility: 'public',
        ...externalFlag,
      });
    } else if (stereotype === 'abstract') {
      elementId = modelStore.createAbstractClass({
        name: label,
        attributeIds: [],
        operationIds: [],
        visibility: 'public',
        ...externalFlag,
      });
      modelStore.setElementMembers(elementId, irAttrs, irOps);
    } else {
      elementId = modelStore.createClass({
        name: label,
        attributeIds: [],
        operationIds: [],
        visibility: 'public',
        ...externalFlag,
      });
      modelStore.setElementMembers(elementId, irAttrs, irOps);
    }

    idMap.set(node.id, elementId);
  }

  // ── Map XMI edges → IR relations ───────────────────────────────────────────
  for (const edge of edges) {
    const sourceId = idMap.get(edge.source);
    const targetId = idMap.get(edge.target);
    if (!sourceId || !targetId) continue;

    const kind = mapEdgeTypeToRelationKind(edge.data?.type ?? edge.type);
    const srcNav = edge.data?.sourceNavigable;
    const tgtNav = edge.data?.targetNavigable;
    // Build semantic ends when the edge carries multiplicity or navigability.
    const hasEndData =
      edge.data?.sourceMultiplicity || edge.data?.targetMultiplicity ||
      srcNav !== undefined || tgtNav !== undefined;

    const relationId = modelStore.createRelation({
      kind,
      sourceId,
      targetId,
      ...externalFlag,
      ...(hasEndData
        ? {
            sourceEnd: {
              elementId: sourceId,
              multiplicity: edge.data?.sourceMultiplicity,
              ...(srcNav !== undefined ? { isNavigable: srcNav } : {}),
            },
            targetEnd: {
              elementId: targetId,
              multiplicity: edge.data?.targetMultiplicity,
              ...(tgtNav !== undefined ? { isNavigable: tgtNav } : {}),
            },
          }
        : {}),
    });

    idMap.set(edge.id, relationId);
  }

  // ── Create VFS file + DiagramView ──────────────────────────────────────────
  const parentId =
    mode === 'project' ? findDiagramsFolderId() : null;

  const fileId = useVFSStore.getState().createFile(
    parentId,
    fileName,
    'CLASS_DIAGRAM',
    '.luml',
    mode === 'standalone',
  );

  const viewNodes: ViewNode[] = nodes
    .filter((n) => idMap.has(n.id))
    .map((n) => ({
      id: crypto.randomUUID(),
      elementId: idMap.get(n.id)!,
      x: n.position.x,
      y: n.position.y,
    }));

  const viewEdges: ViewEdge[] = edges
    .filter((e) => idMap.has(e.id))
    .map((e) => ({
      id: crypto.randomUUID(),
      relationId: idMap.get(e.id)!,
      waypoints: [],
      sourceMultiplicity: e.data?.sourceMultiplicity,
      targetMultiplicity: e.data?.targetMultiplicity,
    }));

  useVFSStore.getState().updateFileContent(fileId, {
    diagramId: fileId,
    nodes: viewNodes,
    edges: viewEdges,
  });

  useWorkspaceStore.getState().openTab(fileId);

  if (mode === 'standalone') {
    useToastStore.getState().show(i18n.t('toast.importedStandalone', { name: fileName }));
  }
}

// ─── Use Case XMI injection ───────────────────────────────────────────────────

/**
 * Parses a use-case XMI file and injects it as a USE_CASE_DIAGRAM VFS file.
 * Actors, UseCases, SystemBoundaries and Relations land in the global ModelStore.
 */
export async function injectUseCaseXmiIntoVFS(
  xmiContent: string,
  fileName: string,
  mode: OpenMode,
): Promise<void> {
  ensureContext(mode, fileName);

  const { actors, useCases, systemBoundaries, relations, actorClasses, positions } =
    UseCaseXmiImporter.import(xmiContent);
  const parsedClasses = actorClasses.length > 0 ? XmiImporterService.import(xmiContent).nodes : [];

  // ── Add all elements to the global SemanticModel in one undo transaction ──
  withUndo('model', `Import use case diagram: ${fileName}`, 'global', (draft) => {
    if (!draft.model) return;
    if (!draft.model.actors)           draft.model.actors = {};
    if (!draft.model.useCases)         draft.model.useCases = {};
    if (!draft.model.systemBoundaries) draft.model.systemBoundaries = {};

    for (const a of actors)   draft.model.actors[a.id]           = a as IRActor;
    for (const u of useCases) draft.model.useCases[u.id]         = u as IRUseCase;
    for (const s of systemBoundaries) draft.model.systemBoundaries[s.id] = s as IRSystemBoundary;
    for (const r of relations) {
      draft.model.relations[r.id] = r as IRRelation;
    }
    // A traced class the model already has is that class, not a second one.
    for (const { actorId, classRef } of actorClasses) {
      const parsed = parsedClasses.find((n) => n.id === classRef)?.data;
      const actor = draft.model.actors[actorId];
      if (!parsed || !actor) continue;
      let classId = Object.values(draft.model.classes).find((c) => c.name === parsed.label)?.id;
      if (!classId) {
        classId = crypto.randomUUID();
        const { irAttrs, irOps } = membersOf(parsed.attributes, parsed.methods);
        for (const attribute of irAttrs) draft.model.attributes[attribute.id] = attribute;
        for (const operation of irOps) draft.model.operations[operation.id] = operation;
        draft.model.classes[classId] = {
          id: classId, kind: 'CLASS', name: parsed.label, visibility: 'public',
          attributeIds: irAttrs.map((a) => a.id), operationIds: irOps.map((o) => o.id),
          ...(parsed.stereotype === 'abstract' ? { isAbstract: true } : {}),
          ...(mode === 'standalone' ? { isExternal: true } : {}),
        };
      }
      actor.classId = classId;
    }
    draft.model.updatedAt = Date.now();
  });

  // ── Create VFS file + DiagramView ─────────────────────────────────────────
  const parentId = mode === 'project' ? findDiagramsFolderId() : null;

  const fileId = useVFSStore.getState().createFile(
    parentId,
    fileName,
    'USE_CASE_DIAGRAM',
    '.luml',
    mode === 'standalone',
  );

  const allElements = [
    ...actors.map(a => ({ id: a.id, kind: 'actor' as const })),
    ...useCases.map(u => ({ id: u.id, kind: 'usecase' as const })),
    ...systemBoundaries.map(s => ({ id: s.id, kind: 'boundary' as const })),
  ];

  const viewNodes: ViewNode[] = allElements.map(el => {
    const pos = positions.get(el.id) ?? { x: 0, y: 0 };
    return {
      id: crypto.randomUUID(),
      elementId: el.id,
      x: pos.x,
      y: pos.y,
      ...(el.kind === 'boundary' && pos.width != null
        ? { width: pos.width, height: pos.height }
        : {}),
    };
  });

  const viewEdges: ViewEdge[] = relations.map(r => ({
    id: crypto.randomUUID(),
    relationId: r.id,
    waypoints: [],
  }));

  useVFSStore.getState().updateFileContent(fileId, {
    diagramId: fileId,
    nodes: viewNodes,
    edges: viewEdges,
  });

  useWorkspaceStore.getState().openTab(fileId);

  if (mode === 'standalone') {
    useToastStore.getState().show(i18n.t('toast.importedStandaloneUseCase', { name: fileName }));
  }
}
