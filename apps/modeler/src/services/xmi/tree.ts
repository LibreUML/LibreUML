/**
 * An XMI document as a tree of elements. Exporters build elements; this is the
 * only place that writes XML, so ids, references and text are escaped once.
 */
import type { DiagramType, DiagramView } from '../../core/domain/vfs/vfs.types';

/** Text, or the ids of the elements it points at. Whatever is empty is left out. */
type Value = string | number | boolean | undefined | null | (string | undefined)[];

export interface XmiElement {
  tag: string;
  attributes: [string, string][];
  children: XmiElement[];
  text?: string;
}
export const attributeOf = (element: XmiElement, name: string) => element.attributes.find(([n]) => n === name)?.[1];
type Child = XmiElement | false | undefined | null;

/** Escape XML special characters for attribute values and text content. */
export function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** An id XMI accepts, from any id of the model. */
export function xmiId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_.-]/g, '_');
}

const written = (value: Value): string => {
  if (Array.isArray(value)) return value.filter((id): id is string => !!id).map(xmiId).join(' ');
  return value === undefined || value === null || value === false ? '' : String(value);
};

/** `uml('subvertex', 'State', id, { name })`; attributes given as a list are references. */
export function uml(
  tag: string, type: string, id: string, attributes: Record<string, Value> = {}, children: Child[] = [],
): XmiElement {
  return {
    tag,
    attributes: [
      ['xmi:type', `uml:${type}`],
      ['xmi:id', xmiId(id)],
      ...Object.entries(attributes).map(([name, value]): [string, string] => [name, written(value)]).filter(([, value]) => value !== ''),
    ],
    children: children.filter((child): child is XmiElement => !!child),
  };
}

/** What sits directly in the model or in a package. */
export const packaged = (type: string, id: string, attributes?: Record<string, Value>, children?: Child[]) =>
  uml('packagedElement', type, id, attributes, children);

const body = (text: string): XmiElement => ({ tag: 'body', attributes: [], children: [], text });

/** Something written in no language in particular: a guard, an effect, a default. */
export const opaque = (tag: string, id: string, text: string, type = 'OpaqueExpression', name?: string) =>
  uml(tag, type, id, { name }, [body(text)]);

export const comment = (id: string, text: string, about: string[] = []) =>
  uml('ownedComment', 'Comment', id, { annotatedElement: about }, [body(text)]);

/** The notes of a diagram. They live only in the drawing, so the drawing gives them. */
export const notesXmi = (view: DiagramView | null) =>
  (view?.nodes ?? []).filter((vn) => !vn.elementId && vn.content?.trim()).map((vn) => comment(vn.id, vn.content!.trim()));

function lines(element: XmiElement, indent: string): string[] {
  const attributes = element.attributes.map(([name, value]) => ` ${name}="${esc(value)}"`).join('');
  if (element.text !== undefined) return [`${indent}<${element.tag}${attributes}>${esc(element.text)}</${element.tag}>`];
  if (element.children.length === 0) return [`${indent}<${element.tag}${attributes}/>`];
  return [
    `${indent}<${element.tag}${attributes}>`,
    ...element.children.flatMap((child) => lines(child, `${indent}  `)),
    `${indent}</${element.tag}>`,
  ];
}

/** Says which diagram this was: a class and a concept, for one, are both a class in UML. */
const kindOf = (type: DiagramType): XmiElement => ({
  tag: 'eAnnotations', attributes: [['xmi:id', 'libreuml'], ['source', 'LibreUML']],
  children: [{ tag: 'details', attributes: [['xmi:id', 'libreuml_type'], ['key', 'type'], ['value', type]], children: [] }],
});

export function xmiDocument(type: DiagramType, modelId: string, name: string, content: Child[]): string {
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<xmi:XMI xmi:version="2.1"`,
    `  xmlns:xmi="http://schema.omg.org/spec/XMI/2.1"`,
    `  xmlns:uml="http://www.eclipse.org/uml2/5.0.0/UML">`,
    `  <xmi:Documentation exporter="LibreUML" exporterVersion="2.0"/>`,
    ...lines({
      tag: 'uml:Model',
      attributes: [['xmi:id', `model_${xmiId(modelId)}`], ['name', name]],
      children: [kindOf(type), ...content.filter((child): child is XmiElement => !!child)],
    }, '  '),
    `</xmi:XMI>`,
  ].join('\n');
}
