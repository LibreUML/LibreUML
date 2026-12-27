/**
 * The element kinds the Model Explorer lists besides classifiers. Adding one is
 * adding a row here.
 */
import { useUiStore } from '../../../../../store/uiStore';
import type { SemanticModel } from '../../../../../core/domain/vfs/vfs.types';

export interface ExplorerKind {
  id: 'actor' | 'useCase' | 'domainEntity' | 'erEntity' | 'state' | 'deploymentNode' | 'artifact' | 'object' | 'component';
  titleKey: string;
  badge: string;
  badgeClass: string;
  elements: (model: SemanticModel) => { id: string; name: string }[];
  /** Opens its properties; absent when it has no editor of its own. */
  edit?: (id: string) => void;
  /** False when removing it needs more than the model (an ER entity takes its ovals along). */
  deletable: boolean;
}

export const EXPLORER_KINDS: ExplorerKind[] = [
  {
    id: 'actor', titleKey: 'sidebar.kinds.actor', badge: 'Ac', badgeClass: 'bg-emerald-500/20 text-emerald-400',
    elements: (m) => Object.values(m.actors ?? {}),
    edit: (id) => useUiStore.getState().openActorProps(id),
    deletable: true,
  },
  {
    id: 'useCase', titleKey: 'sidebar.kinds.useCase', badge: 'UC', badgeClass: 'bg-blue-500/20 text-blue-400',
    elements: (m) => Object.values(m.useCases ?? {}),
    edit: (id) => useUiStore.getState().openUseCaseSpec(id),
    deletable: true,
  },
  {
    id: 'domainEntity', titleKey: 'sidebar.kinds.domainEntity', badge: 'D', badgeClass: 'bg-amber-500/20 text-amber-400',
    elements: (m) => Object.values(m.domainEntities ?? {}),
    edit: (id) => useUiStore.getState().openDomainEntityProps(id),
    deletable: true,
  },
  {
    id: 'erEntity', titleKey: 'sidebar.kinds.erEntity', badge: 'ER', badgeClass: 'bg-slate-500/20 text-slate-400',
    elements: (m) => Object.values(m.erEntities ?? {}),
    deletable: false,
  },
  {
    // Pseudostates have no name of their own: only the states are worth listing.
    id: 'state', titleKey: 'sidebar.kinds.state', badge: 'St', badgeClass: 'bg-orange-500/20 text-orange-400',
    elements: (m) => Object.values(m.stateVertices ?? {}).filter((v) => v.vertexType === 'STATE'),
    edit: (id) => useUiStore.getState().openStateProps(id),
    deletable: true,
  },
  {
    id: 'deploymentNode', titleKey: 'sidebar.kinds.deploymentNode', badge: 'N', badgeClass: 'bg-sky-500/20 text-sky-400',
    elements: (m) => Object.values(m.nodes ?? {}),
    edit: (id) => useUiStore.getState().openDeploymentProps(id),
    deletable: true,
  },
  {
    id: 'artifact', titleKey: 'sidebar.kinds.artifact', badge: 'Ar', badgeClass: 'bg-indigo-500/20 text-indigo-400',
    elements: (m) => Object.values(m.artifacts ?? {}),
    edit: (id) => useUiStore.getState().openDeploymentProps(id),
    deletable: true,
  },
  {
    id: 'object', titleKey: 'sidebar.kinds.object', badge: 'O', badgeClass: 'bg-amber-500/20 text-amber-400',
    elements: (m) => Object.values(m.objectInstances ?? {}),
    edit: (id) => useUiStore.getState().openObjectProps(id),
    deletable: true,
  },
  {
    id: 'component', titleKey: 'sidebar.kinds.component', badge: 'Co', badgeClass: 'bg-violet-500/20 text-violet-400',
    elements: (m) => Object.values(m.components ?? {}),
    edit: (id) => useUiStore.getState().openDeploymentProps(id),
    deletable: true,
  },
];

/** The elements of one kind, by name. */
export function listElements(kind: ExplorerKind, model: SemanticModel) {
  return kind
    .elements(model)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export function countOtherElements(model: SemanticModel | null | undefined): number {
  if (!model) return 0;
  return EXPLORER_KINDS.reduce((total, kind) => total + listElements(kind, model).length, 0);
}
