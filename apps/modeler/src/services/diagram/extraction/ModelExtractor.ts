/**
 * ModelExtractor.ts
 * 
 * Extracts a partial semantic model from the complete model based on
 * the elements referenced in a DiagramView.
 * 
 * Responsibilities:
 * - Extract only elements referenced in the diagram
 * - Extract attributes and operations of those elements
 * - Extract relations between those elements
 * - Maintain referential integrity
 * 
 * Strategy:
 * - Only include elements that appear in view.nodes
 * - Only include relations that connect visible elements
 * - Include dependencies (attributes, operations, packages)
 */

import type {
  SemanticModel,
  DiagramView,
  IRClass,
  IRInterface,
  IREnum,
  IRPackage,
} from '../../../core/domain/vfs/vfs.types';
import { extractDiagramModel } from '../../../utils/extractDiagramModel';

/**
 * Partial semantic model (only diagram elements)
 */
export interface PartialSemanticModel {
  id: string;
  name: string;
  version: string;
  packages: Record<string, IRPackage>;
  classes: Record<string, IRClass>;
  interfaces: Record<string, IRInterface>;
  enums: Record<string, IREnum>;
  dataTypes: NonNullable<SemanticModel['dataTypes']>;
  attributes: NonNullable<SemanticModel['attributes']>;
  operations: NonNullable<SemanticModel['operations']>;
  actors?: NonNullable<SemanticModel['actors']>;
  useCases?: NonNullable<SemanticModel['useCases']>;
  systemBoundaries?: NonNullable<SemanticModel['systemBoundaries']>;
  ucModules?: NonNullable<SemanticModel['ucModules']>;
  activityNodes?: NonNullable<SemanticModel['activityNodes']>;
  objectInstances?: NonNullable<SemanticModel['objectInstances']>;
  components?: NonNullable<SemanticModel['components']>;
  nodes?: NonNullable<SemanticModel['nodes']>;
  artifacts?: NonNullable<SemanticModel['artifacts']>;
  relations: NonNullable<SemanticModel['relations']>;
  packageNames?: string[];
  createdAt: number;
  updatedAt: number;
}

export class ModelExtractor {
  /**
   * Extracts partial model based on the DiagramView
   * 
   * @param view - Diagram view with nodes and edges
   * @param fullModel - Complete semantic model
   * @returns PartialSemanticModel - Model with only used elements
   * 
   * @example
   * ```typescript
   * const extractor = new ModelExtractor();
   * const partial = extractor.extractPartialModel(view, fullModel);
   * // partial solo contiene elementos referenciados en view.nodes
   * ```
   */
  extractPartialModel(
    view: DiagramView,
    fullModel: SemanticModel,
  ): PartialSemanticModel {
    return extractDiagramModel(view, fullModel) as unknown as PartialSemanticModel;
  }
}
