import type { DiagramType } from '../../../../core/domain/vfs/vfs.types';

export type ExportFormat = 'png' | 'svg' | 'xmi' | 'json' | 'sql';

/**
 * The data formats a diagram can be written to, besides images.
 * Architecture diagrams have none: there is no XMI mapping for them and the
 * single-diagram JSON cannot carry their elements (the project file does).
 */
export function dataFormatsFor(diagramType: DiagramType | undefined): ExportFormat[] {
  if (diagramType === 'ARCHITECTURE_DIAGRAM') return [];
  if (diagramType === 'ER_DIAGRAM') return ['sql', 'json'];
  return ['xmi', 'json'];
}
