/**
 * A class, interface, actor or object dragged from an explorer onto a sequence
 * diagram becomes a lifeline that represents it.
 */
import { lifelineSubject } from '../../../core/domain/vfs/lifelineSubjects';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useModelStore } from '../../../store/model.store';
import { getLocalModel } from '../../../store/standaloneModelOps';
import { undoTransaction } from '../../../core/undo/undoBridge';
import type { DiagramView, VFSFile } from '../../../core/domain/vfs/vfs.types';
import { isDiagramView } from '../hooks/useVFSCanvasController';

export interface LifelineDropInput {
  activeTabId: string;
  elementId: string;
  /** Where the pointer was released, in canvas coordinates. */
  canvasX: number;
}

/**
 * 'created', or the element's name when it already has a lifeline here; null
 * when the drag is something else and is for someone else to handle.
 */
export function dropAsLifeline({ activeTabId, elementId, canvasX }: LifelineDropInput): 'created' | { duplicate: string } | null {
  const freshProject = useVFSStore.getState().project;
  if (!freshProject) return null;
  const freshFileNode = freshProject.nodes[activeTabId];
  if (!freshFileNode || freshFileNode.type !== 'FILE') return null;

  if ((freshFileNode as VFSFile).diagramType !== 'SEQUENCE_DIAGRAM') return null;

  const freshContent = (freshFileNode as VFSFile).content;
  if (!isDiagramView(freshContent)) return null;
  const freshView = freshContent as DiagramView;
  const isStandaloneFile = (freshFileNode as VFSFile).standalone === true;

  const model = isStandaloneFile ? getLocalModel(activeTabId) : useModelStore.getState().model;
  const subject = model && lifelineSubject(model, elementId);
  if (!subject) return null;
  const { name: elementName, participantKind } = subject;

  // Duplicate check: any existing lifeline in this diagram that represents the same element.
  const isDuplicate = freshView.nodes.some((vn) => {
    const ll = model.lifelines?.[vn.elementId];
    return ll?.represents === elementId;
  });
  if (isDuplicate) return { duplicate: subject.label };

  // The head (140px wide) is centred on the pointer, at the top of the diagram.
  const lifelineX = canvasX - 70;

  const lifelineId = crypto.randomUUID();
  const viewNodeId = crypto.randomUUID();

  if (isStandaloneFile) {
    undoTransaction({
      label: `Add Lifeline: ${elementName}`,
      scope: activeTabId,
      mutations: [{
        store: 'vfs',
        mutate: (draft) => {
          const fileNode = draft.project?.nodes[activeTabId];
          if (!fileNode || fileNode.type !== 'FILE') return;
          fileNode.localModel = fileNode.localModel ?? {
            id: crypto.randomUUID(), name: 'standalone', version: '1.0.0',
            packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
            attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {},
            objectInstances: {}, components: {}, nodes: {}, artifacts: {}, relations: {},
            createdAt: Date.now(), updatedAt: Date.now(),
          };
          fileNode.localModel.lifelines = fileNode.localModel.lifelines ?? {};
          fileNode.localModel.lifelines[lifelineId] = {
            id: lifelineId, kind: 'LIFELINE', name: elementName,
            participantKind, represents: elementId,
          };
          fileNode.localModel.updatedAt = Date.now();
          if (isDiagramView(fileNode.content)) {
            fileNode.content.nodes.push({ id: viewNodeId, elementId: lifelineId, x: lifelineX, y: 0 });
          }
        },
      }],
    });
  } else {
    undoTransaction({
      label: `Add Lifeline: ${elementName}`,
      scope: 'global',
      mutations: [
        {
          store: 'model',
          mutate: (draft) => {
            if (!draft.model) return;
            draft.model.lifelines = draft.model.lifelines ?? {};
            draft.model.lifelines[lifelineId] = {
              id: lifelineId, kind: 'LIFELINE', name: elementName,
              participantKind, represents: elementId,
            };
            draft.model.updatedAt = Date.now();
          },
        },
        {
          store: 'vfs',
          mutate: (draft) => {
            const fileNode = draft.project?.nodes[activeTabId];
            if (!fileNode || fileNode.type !== 'FILE' || !isDiagramView(fileNode.content)) return;
            fileNode.content.nodes.push({ id: viewNodeId, elementId: lifelineId, x: lifelineX, y: 0 });
          },
        },
      ],
    });
  }
  return 'created';
}
