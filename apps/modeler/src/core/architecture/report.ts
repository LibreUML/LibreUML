/**
 * The repository written as a document: diagrams and scenarios (as Mermaid,
 * which Markdown viewers draw), elements nested the way they are decomposed,
 * relationships and the relation matrix. Pure: the caller resolves names and
 * picks the language.
 */
import { project } from './projection';
import { repositoryTree } from './usage';
import type { DiagramRef, RepositoryNode } from './usage';
import type { ArchElement, ArchitectureModel, ArchScenario } from './types';

export interface ReportDiagram extends DiagramRef {
  viewpoint: string;
  level: string;
  scopeId: string | null;
  /** Elements taken off the diagram: the drawing does not show them either. */
  hiddenIds?: string[];
  /** What a partial view is for. */
  onlyIds?: string[];
}

export interface ReportStrings {
  title: string;
  diagrams: string;
  scenarios: string;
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
  /** Decisions about each element and scenario, already worded (`ADR-0001 Title`), by their id. */
  decisions?: Record<string, string[]>;
  strings: ReportStrings;
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
const cell = (text: string) => oneLine(text).replace(/\|/g, '\\|');
/** Mermaid labels are quoted strings read as HTML. */
const label = (text: string) => oneLine(text).replace(/&/g, '#amp;').replace(/"/g, '#quot;').replace(/</g, '#lt;').replace(/>/g, '#gt;');

/** A copy is described by what it is a copy of, as C4 draws it. */
function kind(model: ArchitectureModel, e: ArchElement, s: ReportStrings): string {
  const described = (e.instanceOf && model.elements[e.instanceOf]) || e;
  const type = s.types[described.type] ?? described.type;
  return described.technology ? `${type}: ${described.technology}` : type;
}

const times = (e: ArchElement) => (e.replicas && e.replicas > 1 ? ` ×${e.replicas}` : '');

/** One diagram as a Mermaid flowchart, or null when its level or scope no longer holds. */
export function mermaidOf(model: ArchitectureModel, diagram: ReportDiagram, s: ReportStrings): string | null {
  const result = project(model, diagram.viewpoint, diagram.level, diagram.scopeId, undefined, {
    pinned: diagram.onlyIds ?? diagram.elementIds,
    hidden: diagram.hiddenIds,
    only: diagram.onlyIds,
  });
  if (!result.ok) return null;
  const { members, neighbours, relations, scope, focus, nested } = result.projection;
  const all = [...members, ...neighbours];
  if (all.length === 0) return null;

  const ids = new Map(all.map((e, i) => [e.id, `n${i}`]));
  const node = (e: ArchElement) => {
    const marks = [e.external ? s.external : '', e.lifecycle && e.lifecycle !== 'ACTIVE' ? s.lifecycle[e.lifecycle] : '']
      .filter(Boolean).map((m) => ` (${m})`).join('');
    // Added after escaping: `label` trims, and the space before a mark matters.
    return `${ids.get(e.id)}["${label(e.name)}<br/>[${label(kind(model, e, s))}]${times(e)}${marks && ` ${label(marks)}`}"]`;
  };
  /** A holder and everything in it, one box inside another. */
  const holder = (e: ArchElement, pad: string): string[] => {
    const inside = members.filter((m) => m.parentId === e.id);
    if (inside.length === 0) return [`${pad}${node(e)}`];
    return [
      `${pad}subgraph ${ids.get(e.id)}["${label(e.name)}<br/>[${label(kind(model, e, s))}]${times(e)}"]`,
      ...inside.flatMap((m) => holder(m, `${pad}  `)),
      `${pad}end`,
    ];
  };

  const lines = ['flowchart TB'];
  if (scope && nested) {
    const top = members.filter((m) => m.parentId === scope.id);
    lines.push(`  subgraph scope["${label(scope.name)}"]`, ...top.flatMap((e) => holder(e, '    ')), '  end');
  } else if (scope && !focus) lines.push(`  subgraph scope["${label(scope.name)}"]`, ...members.map((e) => `    ${node(e)}`), '  end');
  else lines.push(...members.map((e) => `  ${node(e)}`));
  lines.push(...neighbours.map((e) => `  ${node(e)}`));
  for (const r of relations) {
    const text = r.labels.join(' · ');
    lines.push(`  ${ids.get(r.sourceId)} -->${text ? `|"${label(text)}"|` : ''} ${ids.get(r.targetId)}`);
  }
  return lines.join('\n');
}

/** Sequence text is not quoted: `;` would end the statement and `#` starts an entity. */
const message = (text: string) => oneLine(text).replace(/[#;<>]/g, (c) => ({ '#': '#35;', ';': '#59;', '<': '#lt;', '>': '#gt;' })[c]!);

/** A scenario as a Mermaid sequence diagram, or null when it has no steps to draw. */
export function mermaidSequenceOf(model: ArchitectureModel, scenario: ArchScenario): string | null {
  const steps = scenario.steps.filter((step) => model.elements[step.sourceId] && model.elements[step.targetId]);
  if (steps.length === 0) return null;
  const order = [...new Set(steps.flatMap((step) => [step.sourceId, step.targetId]))];
  const ids = new Map(order.map((id, i) => [id, `p${i}`]));
  return [
    'sequenceDiagram',
    '  autonumber',
    ...order.map((id) => `  ${model.elements[id].type === 'PERSON' ? 'actor' : 'participant'} ${ids.get(id)} as ${message(model.elements[id].name)}`),
    ...steps.map((step) => {
      const technology = step.technology ? ` [${step.technology}]` : '';
      return `  ${ids.get(step.sourceId)}->>${ids.get(step.targetId)}: ${message(`${step.label}${technology}`) || '…'}`;
    }),
  ].join('\n');
}

function scenarioBlocks(input: ReportInput): string[] {
  const { model, strings: s, traceNames = {}, decisions = {} } = input;
  const name = (id: string) => model.elements[id]?.name ?? id;
  const all = Object.values(model.scenarios ?? {}).sort((a, b) => a.name.localeCompare(b.name));
  return all.flatMap((scenario) => {
    const chart = mermaidSequenceOf(model, scenario);
    const detail = (title: string, values: string[]) => (values.length ? [`${title}: ${values.join(', ')}`] : []);
    return [
      `### ${oneLine(scenario.name)}`,
      ...(scenario.description ? [oneLine(scenario.description)] : []),
      ...(chart ? [`\`\`\`mermaid\n${chart}\n\`\`\``] : []),
      ...(scenario.steps.length
        ? [scenario.steps.map((step, i) => {
          const technology = step.technology ? ` [${oneLine(step.technology)}]` : '';
          return `${i + 1}. **${oneLine(name(step.sourceId))} → ${oneLine(name(step.targetId))}**: ${oneLine(step.label)}${technology}`;
        }).join('\n')]
        : []),
      ...detail(s.traces, (scenario.traces ?? []).map((id) => traceNames[id]).filter(Boolean)),
      ...detail(s.decisions, decisions[scenario.id] ?? []),
    ];
  });
}

function elementLines(nodes: readonly RepositoryNode[], input: ReportInput, depth: number): string[] {
  const { model } = input;
  const { strings: s, traceNames = {}, decisions = {} } = input;
  const pad = '  '.repeat(depth);
  return nodes.flatMap(({ element: e, children, usedIn }) => {
    const marks = [e.external ? s.external : '', e.lifecycle ? s.lifecycle[e.lifecycle] : ''].filter(Boolean);
    const detail = (name: string, values: string[]) => (values.length ? [`${pad}  - ${name}: ${values.join(', ')}`] : []);
    return [
      `${pad}- **${oneLine(e.name)}** — [${kind(model, e, s)}]${times(e)}${marks.map((m) => ` (${m})`).join('')}`,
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

  const told = scenarioBlocks(input);
  if (told.length) blocks.push(`## ${s.scenarios}`, ...told);

  blocks.push(`## ${s.elements}`, elementLines(repositoryTree(model, diagrams), input, 0).join('\n'));

  // A copy shares its name with what it is a copy of, so it says where it runs.
  const name = (id: string) => {
    const e = model.elements[id];
    if (!e) return id;
    const holder = e.instanceOf && e.parentId ? model.elements[e.parentId] : undefined;
    return holder ? `${e.name} (${holder.name})` : e.name;
  };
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
