/**
 * The repository written as a document: diagrams (as Mermaid, which Markdown
 * viewers draw), elements nested the way they are decomposed, relationships and
 * the relation matrix. Pure: the caller resolves names and picks the language.
 */
import { project } from './projection';
import { repositoryTree } from './usage';
import type { DiagramRef, RepositoryNode } from './usage';
import type { ArchElement, ArchitectureModel } from './types';

export interface ReportDiagram extends DiagramRef {
  viewpoint: string;
  level: string;
  scopeId: string | null;
  /** Elements taken off the diagram: the drawing does not show them either. */
  hiddenIds?: string[];
}

export interface ReportStrings {
  title: string;
  diagrams: string;
  elements: string;
  relations: string;
  matrix: string;
  matrixHint: string;
  from: string;
  relation: string;
  to: string;
  technology: string;
  external: string;
  drawnIn: string;
  traces: string;
  decisions: string;
  empty: string;
  /** Display name per element type and per lifecycle value. */
  types: Record<string, string>;
  lifecycle: Record<string, string>;
}

export interface ReportInput {
  projectName: string;
  model: ArchitectureModel;
  diagrams: readonly ReportDiagram[];
  /** Names of the things elements trace to, by id. */
  traceNames?: Record<string, string>;
  /** Decisions about each element, already worded (`ADR-0001 Title`), by element id. */
  decisions?: Record<string, string[]>;
  strings: ReportStrings;
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
const cell = (text: string) => oneLine(text).replace(/\|/g, '\\|');
/** Mermaid labels are quoted strings read as HTML. */
const label = (text: string) => oneLine(text).replace(/&/g, '#amp;').replace(/"/g, '#quot;').replace(/</g, '#lt;').replace(/>/g, '#gt;');

function kind(e: ArchElement, s: ReportStrings): string {
  const type = s.types[e.type] ?? e.type;
  return e.technology ? `${type}: ${e.technology}` : type;
}

/** One diagram as a Mermaid flowchart, or null when its level or scope no longer holds. */
export function mermaidOf(model: ArchitectureModel, diagram: ReportDiagram, s: ReportStrings): string | null {
  const result = project(model, diagram.viewpoint, diagram.level, diagram.scopeId, undefined, {
    pinned: diagram.elementIds,
    hidden: diagram.hiddenIds,
  });
  if (!result.ok) return null;
  const { members, neighbours, relations, scope, focus } = result.projection;
  const all = [...members, ...neighbours];
  if (all.length === 0) return null;

  const ids = new Map(all.map((e, i) => [e.id, `n${i}`]));
  const node = (e: ArchElement) => {
    const marks = [e.external ? s.external : '', e.lifecycle && e.lifecycle !== 'ACTIVE' ? s.lifecycle[e.lifecycle] : '']
      .filter(Boolean).map((m) => ` (${m})`).join('');
    // Added after escaping: `label` trims, and the space before a mark matters.
    return `${ids.get(e.id)}["${label(e.name)}<br/>[${label(kind(e, s))}]${marks && ` ${label(marks)}`}"]`;
  };

  const lines = ['flowchart TB'];
  if (scope && !focus) lines.push(`  subgraph scope["${label(scope.name)}"]`, ...members.map((e) => `    ${node(e)}`), '  end');
  else lines.push(...members.map((e) => `  ${node(e)}`));
  lines.push(...neighbours.map((e) => `  ${node(e)}`));
  for (const r of relations) {
    const text = r.labels.join(' · ');
    lines.push(`  ${ids.get(r.sourceId)} -->${text ? `|"${label(text)}"|` : ''} ${ids.get(r.targetId)}`);
  }
  return lines.join('\n');
}

function elementLines(nodes: readonly RepositoryNode[], input: ReportInput, depth: number): string[] {
  const { strings: s, traceNames = {}, decisions = {} } = input;
  const pad = '  '.repeat(depth);
  return nodes.flatMap(({ element: e, children, usedIn }) => {
    const marks = [e.external ? s.external : '', e.lifecycle ? s.lifecycle[e.lifecycle] : ''].filter(Boolean);
    const detail = (name: string, values: string[]) => (values.length ? [`${pad}  - ${name}: ${values.join(', ')}`] : []);
    return [
      `${pad}- **${oneLine(e.name)}** — [${kind(e, s)}]${marks.map((m) => ` (${m})`).join('')}`,
      ...(e.description ? [`${pad}  ${oneLine(e.description)}`] : []),
      ...detail(s.drawnIn, usedIn.map((d) => d.name)),
      ...detail(s.traces, (e.traces ?? []).map((id) => traceNames[id]).filter(Boolean)),
      ...detail(s.decisions, decisions[e.id] ?? []),
      ...elementLines(children, input, depth + 1),
    ];
  });
}

export function architectureReport(input: ReportInput): string {
  const { projectName, model, diagrams, strings: s } = input;
  const blocks = [`# ${projectName} — ${s.title}`];
  if (Object.keys(model.elements).length === 0) return `${blocks[0]}\n\n${s.empty}\n`;

  const drawn = diagrams.flatMap((d) => {
    const chart = mermaidOf(model, d, s);
    return chart ? [`### ${d.name}`, `\`\`\`mermaid\n${chart}\n\`\`\``] : [];
  });
  if (drawn.length) blocks.push(`## ${s.diagrams}`, ...drawn);

  blocks.push(`## ${s.elements}`, elementLines(repositoryTree(model, diagrams), input, 0).join('\n'));

  const name = (id: string) => model.elements[id]?.name ?? id;
  const relations = Object.values(model.relations)
    .filter((r) => model.elements[r.sourceId] && model.elements[r.targetId])
    .sort((a, b) => name(a.sourceId).localeCompare(name(b.sourceId)) || name(a.targetId).localeCompare(name(b.targetId)));
  if (relations.length === 0) return `${blocks.join('\n\n')}\n`;

  blocks.push(
    `## ${s.relations}`,
    [
      `| ${s.from} | ${s.relation} | ${s.to} | ${s.technology} |`,
      '|---|---|---|---|',
      ...relations.map((r) => `| ${cell(name(r.sourceId))} | ${cell(r.label)} | ${cell(name(r.targetId))} | ${cell(r.technology ?? '')} |`),
    ].join('\n'),
  );

  const byName = (ids: string[]) => [...new Set(ids)].sort((a, b) => name(a).localeCompare(name(b)));
  const rows = byName(relations.map((r) => r.sourceId));
  const columns = byName(relations.map((r) => r.targetId));
  blocks.push(
    `## ${s.matrix}`,
    s.matrixHint,
    [
      `| | ${columns.map((c) => cell(name(c))).join(' | ')} |`,
      `|---|${columns.map(() => '---|').join('')}`,
      ...rows.map((row) => {
        const cells = columns.map((col) => {
          const verbs = relations.filter((r) => r.sourceId === row && r.targetId === col).map((r) => r.label || '✓');
          return cell(verbs.join('; '));
        });
        return `| **${cell(name(row))}** | ${cells.join(' | ')} |`;
      }),
    ].join('\n'),
  );
  return `${blocks.join('\n\n')}\n`;
}
