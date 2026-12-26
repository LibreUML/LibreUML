/**
 * A class, interface or actor dragged from the explorer onto a sequence diagram
 * becomes a lifeline that represents it.
 */
import { useVFSStore } from '../../../store/project-vfs.store';
import { useModelStore } from '../../../store/model.store';
import { getLocalModel } from '../../../store/standaloneModelOps';
import { undoTransaction } from '../../../core/undo/undoBridge';
import type { DiagramView, VFSFile } from '../../../core/domain/vfs/vfs.types';
import { isDiagramView } from '../hooks/useVFSCanvasController';

export interface LifelineDropInput {
  activeTabId: string;
  /** The drag payload: JSON with the element's id. */
  raw: string;
  /** Where the pointer was released, in canvas coordinates. */
  canvasX: number;
}

/** Returns the element's name when it already has a lifeline here, otherwise null. */
export function dropAsLifeline({ activeTabId, raw, canvasX }: LifelineDropInput): string | null {
  const freshProject = useVFSStore.getState().project;
  if (!freshProject) return null;
  const freshFileNode = freshProject.nodes[activeTabId];
  if (!freshFileNode || freshFileNode.type !== 'FILE') return null;

  if ((freshFileNode as VFSFile).diagramType !== 'SEQUENCE_DIAGRAM') return null;

  const freshContent = (freshFileNode as VFSFile).content;
  if (!isDiagramView(freshContent)) return null;
  const freshView = freshContent as DiagramView;
  const isStandaloneFile = (freshFileNode as VFSFile).standalone === true;

  let parsed: { elementId: string };
  try { parsed = JSON.parse(raw); }
  catch { return null; }
  const { elementId } = parsed;

  const model = isStandaloneFile ? getLocalModel(activeTabId) : useModelStore.getState().model;
  if (!model) return null;

  // Infer participantKind and display name from the element type.
  type ParticipantKind = 'CLASS' | 'INTERFACE' | 'ACTOR' | 'ANONYMOUS';
  let participantKind: ParticipantKind = 'ANONYMOUS';
  let elementName = 'Lifeline';

  if (model.classes[elementId]) {
    participantKind = 'CLASS';
    elementName = model.classes[elementId].name;
  } else if (model.interfaces[elementId]) {
    participantKind = 'INTERFACE';
    elementName = model.interfaces[elementId].name;
  } else if (model.actors[elementId]) {
    participantKind = 'ACTOR';
    elementName = model.actors[elementId].name;
  }

  // Duplicate check: any existing lifeline in this diagram that represents the same element.
  const isDuplicate = freshView.nodes.some((vn) => {
    const ll = model.lifelines?.[vn.elementId];
    return ll?.represents === elementId;
  });
  if (isDuplicate) {
    return elementName;
  }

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
        mutate: (draft: any) => {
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
          mutate: (draft: any) => {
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
          mutate: (draft: any) => {
            const fileNode = draft.project?.nodes[activeTabId];
            if (!fileNode || fileNode.type !== 'FILE' || !isDiagramView(fileNode.content)) return;
            fileNode.content.nodes.push({ id: viewNodeId, elementId: lifelineId, x: lifelineX, y: 0 });
          },
        },
      ],
    });
  }
  return null;
}
