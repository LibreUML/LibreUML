import type { IRClass, IREnum, IRInterface, SemanticModel } from '../../core/domain/vfs/vfs.types';
import type { NodeSection, NodeViewModel } from '../../adapters/view-models/node.view-model';
import { getClassShapeSize } from '../shapes/ClassShape';

export type ElementKind = 'CLASS' | 'ABSTRACT_CLASS' | 'INTERFACE' | 'ENUM';
type Classifier = IRClass | IRInterface | IREnum;

/** UML visibility symbol — mirrors classDiagramNodes.irVisSymbol. */
function visSymbol(v: string | undefined): string {
  switch (v) {
    case 'private':   return '-';
    case 'protected': return '#';
    case 'package':   return '~';
    default:          return '+';
  }
}

/**
 * Builds the rendered section text for a classifier exactly like the live
 * canvas does (see classDiagramNodes.buildSections), so measured sizes match
 * what the user will actually see.
 */
function buildSections(model: SemanticModel, element: Classifier, kind: ElementKind): NodeSection[] {
  if (kind === 'ENUM') {
    return [{
      id: 'literals',
      items: ((element as IREnum).literals ?? []).map((lit, i) => ({
        id: `${element.id}-lit-${i}`,
        text: lit.name,
      })),
    }];
  }

  const attrs = ((element as IRClass).attributeIds ?? []).map((id) => model.attributes[id]).filter(Boolean);
  const ops = ((element as IRClass).operationIds ?? []).map((id) => model.operations[id]).filter(Boolean);

  return [
    {
      id: 'attributes',
      items: attrs.map((a) => ({
        id: a.id,
        text: `${visSymbol(a.visibility)}${a.name}: ${a.type}${a.multiplicity === '*' || a.multiplicity === '0..*' ? '[]' : ''}`,
      })),
    },
    {
      id: 'operations',
      items: ops.map((o) => {
        const paramsStr = (o.parameters ?? []).map((p) => `${p.name}: ${p.type}`).join(', ');
        const isConstructor = o.name === element.name;
        const text = isConstructor
          ? `${visSymbol(o.visibility)}${o.name}(${paramsStr})`
          : `${visSymbol(o.visibility)}${o.name}(${paramsStr}): ${o.returnType ?? 'void'}`;
        return { id: o.id, text };
      }),
    },
  ];
}

/**
 * Returns the real rendered {width, height} of a classifier node, accounting
 * for its name, stereotype and every attribute/operation/literal. Reuses the
 * exact ClassShape measurement so auto-layout matches the rendered canvas and
 * nodes never overlap.
 */
export function measureElementSize(
  model: SemanticModel,
  element: Classifier,
  kind: ElementKind,
): { width: number; height: number } {
  const stereotype =
    kind === 'ABSTRACT_CLASS' ? 'abstract'
    : kind === 'INTERFACE' ? 'interface'
    : kind === 'ENUM' ? 'enum'
    : undefined;

  const vm = {
    id: '',
    domainId: element.id,
    label: element.name,
    stereotype,
    sections: buildSections(model, element, kind),
    style: {
      containerClass: '',
      headerClass: '',
      badgeColor: '',
      labelFormat: kind === 'INTERFACE' ? 'font-normal' : kind === 'ABSTRACT_CLASS' ? 'italic font-bold' : 'font-bold',
      showStereotype: kind !== 'CLASS',
    },
  } as NodeViewModel;

  return getClassShapeSize(vm);
}
