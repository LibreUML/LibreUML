/** What every import needs first: a project to put the diagram in. */
import type { RelationKind, LibreUMLProject, VFSFile, VFSFolder } from '../../core/domain/vfs/vfs.types';
import { useModelStore } from '../../store/model.store';
import { useVFSStore } from '../../store/project-vfs.store';

// ─── Shared helpers ───────────────────────────────────────────────────────────

export type OpenMode = 'project' | 'standalone';

export function mapVisibility(v: string): 'public' | 'private' | 'protected' | 'package' {
  switch (v) {
    case '+': return 'public';
    case '-': return 'private';
    case '#': return 'protected';
    case '~': return 'package';
    default:  return 'public';
  }
}

export function mapEdgeTypeToRelationKind(type?: string): RelationKind {
  switch (type?.toLowerCase()) {
    case 'inheritance':    return 'GENERALIZATION';
    case 'implementation': return 'REALIZATION';
    case 'dependency':     return 'DEPENDENCY';
    case 'aggregation':    return 'AGGREGATION';
    case 'composition':    return 'COMPOSITION';
    default:               return 'ASSOCIATION';
  }
}

/** Creates a minimal project scaffold for standalone imports with no active project. */
function scaffoldProject(projectName: string): LibreUMLProject {
  const now = Date.now();
  const modelFileId = crypto.randomUUID();
  const diagramsFolderId = crypto.randomUUID();

  const modelFile: VFSFile = {
    id: modelFileId,
    name: 'domain.model',
    type: 'FILE',
    parentId: null,
    diagramType: 'UNSPECIFIED',
    extension: '.model',
    isExternal: false,
    content: null,
    createdAt: now,
    updatedAt: now,
  };

  const diagramsFolder: VFSFolder = {
    id: diagramsFolderId,
    name: 'diagrams',
    type: 'FOLDER',
    parentId: null,
    createdAt: now,
    updatedAt: now,
  };

  return {
    id: crypto.randomUUID(),
    projectName,
    version: '1.0.0',
    domainModelId: modelFileId,
    nodes: {
      [modelFileId]: modelFile,
      [diagramsFolderId]: diagramsFolder,
    },
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Ensures a VFS project and SemanticModel are present.
 * For 'project' mode, throws if no project is loaded.
 * For 'standalone' mode, auto-scaffolds a minimal project if none exists.
 */
export function ensureContext(mode: OpenMode, name: string): void {
  const modelStore = useModelStore.getState();

  if (mode === 'project') {
    if (!useVFSStore.getState().project) {
      throw new Error(
        'No active project. Create or open a project first, then use "Add to Project".',
      );
    }
  } else {
    if (!useVFSStore.getState().project) {
      const scaffold = scaffoldProject(name);
      modelStore.initModel(scaffold.domainModelId);
      useVFSStore.getState().loadProject(scaffold);
    }
  }

  if (!modelStore.model) {
    modelStore.initModel(useVFSStore.getState().project!.domainModelId);
  }
}

/** Finds the "diagrams" folder ID in the current project, or null if absent. */
export function findDiagramsFolderId(): string | null {
  const project = useVFSStore.getState().project!;
  const nodes = project.nodes as Record<string, VFSFile | VFSFolder>;
  return (
    Object.values(nodes).find(
      (n) => n.type === 'FOLDER' && n.name === 'diagrams',
    )?.id ?? null
  );
}
