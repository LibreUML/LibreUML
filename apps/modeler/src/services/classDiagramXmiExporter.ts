/**
 * Class diagram to XMI 2.1 / UML 2.5: the classifiers and packages it draws,
 * the lines between them, and its notes as comments.
 */
import type { DiagramView, SemanticModel } from '../core/domain/vfs/vfs.types';
import { classifierOf, classifierXmi, isInner, lineXmi, Types } from './xmi/classifiers';
import { inPackages } from './xmi/packages';
import { notesXmi, xmiDocument } from './xmi/tree';

export function buildClassDiagramXmi(model: SemanticModel, view: DiagramView | null, name: string): string {
  const drawn = view
    ? [...new Set(view.nodes.map((vn) => vn.elementId))]
    : [model.classes, model.interfaces, model.enums, model.packages].flatMap((all) => Object.keys(all));
  const classifiers = drawn.flatMap((id) => classifierOf(model, id) ?? []);
  const types = new Types(model, classifiers.map((c) => c.id));

  // A dependency can also start or end at a package.
  const written = new Set([...classifiers.map((c) => c.id), ...drawn.filter((id) => model.packages[id])]);
  const relations = Object.values(model.relations).filter((r) => written.has(r.sourceId) && written.has(r.targetId));
  const content = classifiers.map((c) => ({
    packageName: c.packageName,
    element: classifierXmi(model, c, types, relations.filter((r) => r.sourceId === c.id && isInner(model, r))),
  }));

  const type = classifiers.length === 0 && drawn.some((id) => model.packages[id]) ? 'PACKAGE_DIAGRAM' : 'CLASS_DIAGRAM';
  return xmiDocument(type, model.id, name, [
    ...types.elements(),
    ...inPackages(model, content, drawn),
    ...relations.filter((r) => !isInner(model, r)).map(lineXmi),
    ...notesXmi(view),
  ]);
}
