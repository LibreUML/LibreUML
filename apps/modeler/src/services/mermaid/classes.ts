/** A Mermaid `classDiagram`, as classes and relations of the model. */
import type { IRRelation, RelationKind, SemanticModel, ViewEdge, ViewNode } from '../../core/domain/vfs/vfs.types';
import { isValidMultiplicity } from '../../core/domain/multiplicity.utils';
import { measureElementSize } from '../../canvas/engine/elementSize';
import { getNoteShapeSize } from '../../canvas/shapes/NoteShape';
import type { NodeViewModel, NoteViewModel } from '../../adapters/view-models/node.view-model';
import { readGenericText, readLiteral, readMember } from './classMembers';
import { emptyModel } from '../../store/emptyModel';
import { plainText, type MermaidDiagram, type MermaidSource, type SkipReason, type Statement } from './source';

const NAME = '(?:`[^`]+`|[\\p{L}\\p{N}_]+(?:-[\\p{L}\\p{N}_]+)*)';
const GENERICS = '(?:~[^\\s"{}]*~)?';
const LEFT = '(?:<\\||\\(\\)|\\*|<|(?<=[\\s"])o)?';
const RIGHT = '(?:\\|>|\\(\\)|\\*|>|o(?=[\\s"]))?';
const RELATION = new RegExp(
  `^(${NAME})${GENERICS}\\s*(?:"([^"]*)")?\\s*(${LEFT})(--|\\.\\.)(${RIGHT})\\s*(?:"([^"]*)")?\\s*(${NAME})${GENERICS}\\s*(?::(?!::)\\s*(.*))?$`, 'u');
const DECLARATION = new RegExp(
  `^class\\s+(${NAME})\\s*(?:~([^"{}]+)~)?\\s*(?:\\[\\s*"([^"]*)"\\s*\\])?\\s*(?:<<([^>]+)>>)?\\s*(?::::\\s*[\\w-]+)?\\s*(?:<<([^>]+)>>)?\\s*(\\{.*)?$`, 'u');
const MEMBER = new RegExp(`^(${NAME})${GENERICS}\\s*:(?!:)\\s*(.+)$`, 'u');
const ANNOTATION = new RegExp(`^<<([^>]+)>>\\s*(${NAME})?$`, 'u');

interface Draft {
  name: string;
  generics?: string;
  packageName?: string;
  annotations: string[];
  members: Statement[];
}

interface Line { from: string; to: string; kind: RelationKind; name?: string; fromMany?: string; toMany?: string; fromNavigable?: boolean; toNavigable?: boolean }

/** What an end of the line says about the other: its kind, seen from the marked end. */
const MARKS: Record<string, (solid: boolean) => RelationKind> = {
  '<|': (solid) => (solid ? 'GENERALIZATION' : 'REALIZATION'),
  '|>': (solid) => (solid ? 'GENERALIZATION' : 'REALIZATION'),
  '()': () => 'REALIZATION',
  '*': () => 'COMPOSITION',
  o: () => 'AGGREGATION',
  '<': (solid) => (solid ? 'ASSOCIATION' : 'DEPENDENCY'),
  '>': (solid) => (solid ? 'ASSOCIATION' : 'DEPENDENCY'),
};
/** The mark that decides, when both ends have one. */
const STRONGEST = ['<|', '|>', '()', '*', 'o', '<', '>'];

/** `n` and `many` are how people write `*`. */
function multiplicity(text: string | undefined): string | undefined {
  const value = text?.trim().replace(/\bn\b|\bmany\b/gi, '*').replace(/\s+/g, '');
  return value || undefined;
}

export async function readClasses(source: MermaidSource): Promise<MermaidDiagram> {
  const skipped: MermaidDiagram['skipped'] = [];
  const skip = (statement: Statement, reason: SkipReason) => skipped.push({ ...statement, reason });
  const drafts = new Map<string, Draft>();
  const lines: Line[] = [];
  const notes: { text: string; about?: string }[] = [];
  const lollipops = new Set<string>();
  const namespaces: string[] = [];
  let direction = 'TB';
  let body: Draft | null = null;

  const clean = (name: string) => name.replace(/^`|`$/g, '');
  const draft = (written: string): Draft => {
    const key = clean(written);
    let found = drafts.get(key);
    if (!found) drafts.set(key, found = { name: plainText(key), annotations: [], members: [] });
    return found;
  };
  const intoBody = (target: Draft, statement: Statement) => {
    // `<<interface>>` may share its line with a member.
    const [, noted, rest] = /^(?:<<([^>]+)>>)?\s*(.*)$/.exec(statement.text)!;
    if (noted) target.annotations.push(noted.trim());
    if (rest) target.members.push({ ...statement, text: rest });
  };

  for (const statement of source.statements) {
    const { text } = statement;
    if (body) {
      const closed = text.endsWith('}');
      const inside = closed ? text.slice(0, -1).trim() : text;
      if (inside) intoBody(body, { ...statement, text: inside });
      if (closed) body = null;
      continue;
    }
    if (text === '}') {
      if (namespaces.pop() === undefined) skip(statement, 'unreadable');
      continue;
    }
    const namespace = /^namespace\s+([^\s{["]+)\s*(?:\[\s*"([^"]*)"\s*\])?\s*\{?$/.exec(text);
    if (namespace) { namespaces.push(clean(namespace[1])); continue; }
    if (text === '{') continue;

    const declared = DECLARATION.exec(text);
    if (declared) {
      const target = draft(declared[1]);
      if (declared[2]) target.generics = `<${readGenericText(declared[2])}>`;
      if (declared[3]) target.name = plainText(declared[3]);
      target.annotations.push(...[declared[4], declared[5]].filter(Boolean));
      if (namespaces.length > 0) target.packageName = namespaces.join('.');
      if (declared[6] !== undefined) {
        const inline = declared[6].slice(1).trim();
        const closed = inline.endsWith('}');
        const inside = (closed ? inline.slice(0, -1) : inline).trim();
        if (inside) intoBody(target, { ...statement, text: inside });
        if (!closed) body = target;
      }
      continue;
    }
    const annotated = ANNOTATION.exec(text);
    if (annotated?.[2]) { draft(annotated[2]).annotations.push(annotated[1].trim()); continue; }

    const related = RELATION.exec(text);
    if (related) {
      const [, left, leftMany, leftMark, body_, rightMark, rightMany, right, label] = related;
      draft(left); draft(right);
      if (leftMark === '()') lollipops.add(clean(left));
      if (rightMark === '()') lollipops.add(clean(right));
      const solid = body_ === '--';
      const mark = STRONGEST.find((m) => m === leftMark || m === rightMark);
      const kind = mark ? MARKS[mark](solid) : solid ? 'ASSOCIATION' : 'DEPENDENCY';
      // The model points a line at the parent, the interface or the whole.
      const atLeft = mark !== undefined && mark === leftMark;
      const weaker = atLeft ? rightMark : leftMark;
      if (weaker && !['<', '>'].includes(weaker)) skip(statement, 'secondHead');
      const association = kind === 'ASSOCIATION' || kind === 'AGGREGATION' || kind === 'COMPOSITION';
      const ends = [{ name: clean(left), many: leftMany, points: leftMark === '<' }, { name: clean(right), many: rightMany, points: rightMark === '>' }];
      const [from, to] = atLeft ? [ends[1], ends[0]] : ends;
      const counts = [from.many, to.many].map(multiplicity);
      if (counts.some((c) => !isValidMultiplicity(c))) skip(statement, 'cardinality');
      lines.push({
        from: from.name, to: to.name, kind, name: label ? plainText(label) : undefined,
        ...(association ? {
          fromMany: isValidMultiplicity(counts[0]) ? counts[0] : undefined, toMany: isValidMultiplicity(counts[1]) ? counts[1] : undefined,
          fromNavigable: from.points || undefined, toNavigable: to.points || undefined,
        } : {}),
      });
      continue;
    }

    const turned = /^direction\s+(TB|TD|BT|LR|RL)$/i.exec(text);
    if (turned) { direction = turned[1].toUpperCase().replace('TD', 'TB'); continue; }
    const note = /^note\s+(?:for\s+(\S+)\s+)?"([\s\S]*)"$/i.exec(text);
    if (note) {
      if (note[1]) draft(note[1]);
      notes.push({ text: plainText(note[2], '\n'), about: note[1] && clean(note[1]) });
      continue;
    }
    if (/^(style|classDef|cssClass)\b/.test(text)) { skip(statement, 'styling'); continue; }
    if (/^(click|link|callback)\b/.test(text)) { skip(statement, 'interaction'); continue; }
    const member = MEMBER.exec(text);
    if (member) { intoBody(draft(member[1]), { ...statement, text: member[2] }); continue; }
    skip(statement, 'unreadable');
  }

  const model = emptyModel('mermaid');
  const idByName = new Map([...drafts.keys()].map((key) => [key, crypto.randomUUID()]));
  const names = new Set([...drafts].flatMap(([key, d]) => [key, d.name]));
  for (const [key, d] of drafts) addClassifier(model, idByName.get(key)!, d, lollipops.has(key), (n) => names.has(n), skip);
  const packages = new Set([...drafts.values()].flatMap((d) => d.packageName ?? []));
  if (packages.size > 0) model.packageNames = [...packages];

  for (const line of lines) {
    const id = crypto.randomUUID();
    const [sourceId, targetId] = [idByName.get(line.from)!, idByName.get(line.to)!];
    const end = (elementId: string, many?: string, navigable?: boolean) => (many || navigable
      ? { elementId, ...(many ? { multiplicity: many } : {}), ...(navigable ? { isNavigable: true } : {}) } : undefined);
    const sourceEnd = end(sourceId, line.fromMany, line.fromNavigable);
    const targetEnd = end(targetId, line.toMany, line.toNavigable);
    const relation: IRRelation = {
      id, kind: line.kind, sourceId, targetId,
      ...(line.name ? { name: line.name } : {}), ...(sourceEnd ? { sourceEnd } : {}), ...(targetEnd ? { targetEnd } : {}),
    };
    model.relations[id] = relation;
  }

  return {
    type: 'CLASS_DIAGRAM', title: source.title, model, skipped,
    view: await arrange(model, [...idByName.values()], notes.map((n) => ({
      text: n.text, title: n.about && drafts.get(n.about)?.name, about: n.about && idByName.get(n.about),
    })), direction),
  };
}

function addClassifier(
  model: SemanticModel, id: string, d: Draft, lollipop: boolean, known: (name: string) => boolean,
  skip: (statement: Statement, reason: SkipReason) => void,
): void {
  const is = (...words: string[]) => d.annotations.some((a) => words.includes(a.toLowerCase()));
  const stereotypes = d.annotations.filter((a) => !/^(interface|abstract|enum|enumeration)$/i.test(a));
  const common = {
    id, name: d.name, visibility: 'public' as const,
    ...(d.packageName ? { packageName: d.packageName } : {}), ...(stereotypes.length > 0 ? { stereotypes } : {}),
  };
  if (is('enum', 'enumeration')) {
    const literals = d.members.flatMap((m) => {
      const literal = readLiteral(m.text);
      if (!literal) skip(m, 'enumMember');
      return literal ?? [];
    });
    model.enums[id] = { ...common, kind: 'ENUM', literals };
    return;
  }
  const attributeIds: string[] = [];
  const operationIds: string[] = [];
  for (const statement of d.members) {
    const read = readMember(statement.text, known);
    if (!read) { skip(statement, 'unreadable'); continue; }
    const memberId = crypto.randomUUID();
    if (read.member === 'attribute') {
      const { member: _, ...attribute } = read;
      model.attributes[memberId] = { ...attribute, id: memberId, kind: 'ATTRIBUTE' };
      attributeIds.push(memberId);
    } else {
      const { member: _, ...operation } = read;
      model.operations[memberId] = { ...operation, id: memberId, kind: 'OPERATION' };
      operationIds.push(memberId);
    }
  }
  const owner = { ...common, attributeIds, operationIds, ...(d.generics ? { generics: d.generics } : {}) };
  if (is('interface') || lollipop) model.interfaces[id] = { ...owner, kind: 'INTERFACE' };
  else model.classes[id] = { ...owner, kind: 'CLASS', ...(is('abstract') ? { isAbstract: true } : {}) };
}

/** Parents, interfaces and wholes go first, as Mermaid and any hand would draw them. */
const TARGET_FIRST = new Set<RelationKind>(['GENERALIZATION', 'REALIZATION', 'COMPOSITION', 'AGGREGATION']);

async function arrange(
  model: SemanticModel, elementIds: string[], notes: { text: string; title?: string; about?: string }[], direction: string,
): Promise<MermaidDiagram['view']> {
  const { default: dagre } = await import('dagre');
  const graph = new dagre.graphlib.Graph({ multigraph: true });
  graph.setGraph({ rankdir: direction, nodesep: 70, ranksep: 100, edgesep: 30, marginx: 40, marginy: 40 });
  graph.setDefaultEdgeLabel(() => ({}));

  const nodes: ViewNode[] = [];
  const add = (node: Omit<ViewNode, 'id' | 'x' | 'y'>, size: { width: number; height: number }) => {
    const id = crypto.randomUUID();
    graph.setNode(id, { width: size.width, height: size.height });
    nodes.push({ ...node, id, x: 0, y: 0 });
    return id;
  };
  const viewIds = new Map<string, string>();
  for (const elementId of elementIds) {
    const element = model.classes[elementId] ?? model.interfaces[elementId] ?? model.enums[elementId];
    const kind = element.kind === 'CLASS' ? (element.isAbstract ? 'ABSTRACT_CLASS' : 'CLASS') : element.kind;
    viewIds.set(elementId, add({ elementId }, measureElementSize(model, element, kind)));
  }
  for (const note of notes) {
    const id = add({ elementId: '', content: note.text, ...(note.title ? { noteTitle: note.title } : {}) },
      getNoteShapeSize({ content: note.text, title: note.title } as NoteViewModel & NodeViewModel));
    if (note.about) graph.setEdge(viewIds.get(note.about)!, id);
  }
  const edges: ViewEdge[] = Object.values(model.relations).map((relation) => {
    const [source, target] = [viewIds.get(relation.sourceId)!, viewIds.get(relation.targetId)!];
    const [first, then] = TARGET_FIRST.has(relation.kind) ? [target, source] : [source, target];
    const label = relation.name ? { width: relation.name.length * 7, height: 16 } : {};
    if (first !== then) graph.setEdge(first, then, label, relation.id);
    return { id: crypto.randomUUID(), relationId: relation.id, waypoints: [], routingMode: 'straight' };
  });
  dagre.layout(graph);
  return {
    diagramId: '', edges,
    nodes: nodes.map((node) => {
      const placed = graph.node(node.id);
      return { ...node, x: Math.round(placed.x - placed.width / 2), y: Math.round(placed.y - placed.height / 2) };
    }),
  };
}
