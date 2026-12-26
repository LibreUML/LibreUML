import type { RelationKind } from '../core/domain/vfs/vfs.types';

/** Edge kinds whose "properties" action opens the inline panel (multiplicity/roles). */
export const INLINE_PANEL_KINDS = new Set<RelationKind>(['ASSOCIATION', 'AGGREGATION', 'COMPOSITION']);
