/** Reading the model the way the explorer shows it. */
import type { UmlClassNode, UmlAttribute, UmlMethod, visibility as UmlVisibility } from '../../../types/diagram.types';
import type { SemanticModel } from '../../../../../core/domain/vfs/vfs.types';

function irVisToSymbol(v: string | undefined): UmlVisibility {
  if (v === "private") return "-";
  if (v === "protected") return "#";
  if (v === "package") return "~";
  return "+";
}

export function irToUmlNodes(model: SemanticModel): UmlClassNode[] {
  const nodes: UmlClassNode[] = [];

  for (const cls of Object.values(model.classes)) {
    if (cls.isExternal) continue;
    const attributes: UmlAttribute[] = cls.attributeIds.flatMap((id) => {
      const a = model.attributes[id];
      if (!a) return [];
      return [{
        id: a.id,
        name: a.name,
        type: a.type,
        visibility: irVisToSymbol(a.visibility),
        isArray: a.multiplicity === "*" || a.multiplicity === "0..*",
      }];
    });
    const methods: UmlMethod[] = cls.operationIds.flatMap((id) => {
      const o = model.operations[id];
      if (!o) return [];
      return [{
        id: o.id,
        name: o.name,
        returnType: o.returnType ?? "void",
        visibility: irVisToSymbol(o.visibility),
        parameters: o.parameters.map((p) => ({ name: p.name, type: p.type })),
      }];
    });
    nodes.push({
      id: cls.id,
      type: "umlClass",
      position: { x: 0, y: 0 },
      data: {
        label: cls.name,
        stereotype: cls.isAbstract ? "abstract" : "class",
        package: cls.packageName ?? "",
        attributes,
        methods,
      },
    });
  }

  for (const iface of Object.values(model.interfaces)) {
    if (iface.isExternal) continue;
    const methods: UmlMethod[] = iface.operationIds.flatMap((id) => {
      const o = model.operations[id];
      if (!o) return [];
      return [{
        id: o.id,
        name: o.name,
        returnType: o.returnType ?? "void",
        visibility: irVisToSymbol(o.visibility),
        parameters: o.parameters.map((p) => ({ name: p.name, type: p.type })),
      }];
    });
    nodes.push({
      id: iface.id,
      type: "umlClass",
      position: { x: 0, y: 0 },
      data: {
        label: iface.name,
        stereotype: "interface",
        package: iface.packageName ?? "",
        attributes: [],
        methods,
      },
    });
  }

  for (const enm of Object.values(model.enums)) {
    if (enm.isExternal) continue;
    nodes.push({
      id: enm.id,
      type: "umlClass",
      position: { x: 0, y: 0 },
      data: {
        label: enm.name,
        stereotype: "enum",
        package: enm.packageName ?? "",
        attributes: [],
        methods: [],
      },
    });
  }

  return nodes;
}
