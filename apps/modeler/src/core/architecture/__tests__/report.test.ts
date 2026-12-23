import { describe, expect, it } from 'vitest';
import { architectureReport, mermaidOf, mermaidSequenceOf } from '../report';
import type { ReportDiagram, ReportStrings } from '../report';
import { deployedModel, must, expensesModel } from './fixtures';
import { addRelation } from '../repository';
import en from '../../../i18n/locales/en.json';
import es from '../../../i18n/locales/es.json';

const strings = en.architecture.report as ReportStrings;

const context: ReportDiagram = { id: 'd1', name: 'Context', elementIds: ['user', 'expenses'], viewpoint: 'C4', level: 'CONTEXT', scopeId: null };
const containers: ReportDiagram = { id: 'd2', name: 'Containers', elementIds: ['app'], viewpoint: 'C4', level: 'CONTAINER', scopeId: 'expenses' };

describe('architectureReport', () => {
  const model = expensesModel();
  model.elements.app = { ...model.elements.app, technology: 'Kotlin', description: 'The\napp', lifecycle: 'PROPOSED', traces: ['u', 'gone'] };
  const report = architectureReport({
    projectName: 'Gastos', model, diagrams: [context, containers],
    traceNames: { u: 'Save money' }, decisions: { app: ['ADR-0001 Keep it local'] }, strings,
  });

  it('draws each diagram, with the scope as a boundary', () => {
    expect(report).toContain('### Context\n\n```mermaid\nflowchart TB');
    const chart = mermaidOf(model, containers, strings)!;
    expect(chart).toContain('subgraph scope["Gastos"]');
    expect(chart).toContain('<br/>[Container: Kotlin] (proposed)');
    expect(mermaidOf(model, context, strings)).not.toContain('subgraph');
  });

  it('draws the subject of a context diagram as a box among the others', () => {
    const chart = mermaidOf(model, { ...context, level: 'SYSTEM_CONTEXT', scopeId: 'expenses' }, strings)!;
    expect(chart).not.toContain('subgraph');
    expect(chart).toContain('Gastos');
    expect(chart).not.toContain('App móvil');
  });

  it('leaves out what was taken off the diagram, as the drawing does', () => {
    expect(mermaidOf(model, context, strings)).toContain('Usuario');
    expect(mermaidOf(model, { ...context, hiddenIds: ['user'] }, strings)).not.toContain('Usuario');
  });

  it('nests parts under their wholes, with what is known about each', () => {
    expect(report).toContain('  - **App móvil** — [Container: Kotlin] (proposed)\n    The app\n    - Drawn in: Containers');
    expect(report).toContain('- Traces: Save money\n');
    expect(report).toContain('- Decisions: ADR-0001 Keep it local');
  });

  it('lists the relationships and crosses them in a matrix, rows acting on columns', () => {
    expect(report).toContain('## Relationships');
    const matrix = report.slice(report.indexOf('## Relation matrix'));
    const [head, , ...rows] = matrix.split('\n').filter((l) => l.startsWith('|'));
    const columns = head.split('|').slice(2, -1).map((c) => c.trim());
    const usuario = rows.find((r) => r.startsWith('| **Usuario**'))!.split('|').slice(2, -1).map((c) => c.trim());
    expect(usuario[columns.indexOf('App móvil')]).not.toBe('');
    expect(usuario.filter((c) => c !== '')).toHaveLength(1);
  });

  it('says where a copy runs, so it is not taken for what it is a copy of', () => {
    const deployed = deployedModel();
    const copy = Object.values(deployed.elements).find((e) => e.instanceOf === 'app')!;
    const holder = deployed.elements[copy.parentId!].name;
    const infra = must(addRelation(deployed, { id: 'serves', viewpoint: 'C4', type: 'USES', sourceId: 'user', targetId: copy.id, label: 'Installs' })).model;
    const text = architectureReport({ projectName: 'T', model: infra, diagrams: [], strings });
    expect(text).toContain(`| Usuario | Installs | App móvil (${holder}) |  |`);
    expect(text).toContain(`| Usuario | Registra movimientos | App móvil |  |`);
  });

  it('keeps odd names from breaking the chart or the tables', () => {
    const odd = expensesModel();
    odd.elements.expenses = { ...odd.elements.expenses, name: 'A "quoted" <tag> | pipe' };
    const text = architectureReport({ projectName: 'P', model: odd, diagrams: [context], strings });
    expect(mermaidOf(odd, context, strings)).toContain('A #quot;quoted#quot; #lt;tag#gt; | pipe');
    expect(text).not.toMatch(/\| A "quoted" <tag> \| pipe \|/);
  });

  it('says so when there is nothing, and skips a diagram that no longer makes sense', () => {
    const none = architectureReport({ projectName: 'P', model: { elements: {}, relations: {} }, diagrams: [], strings });
    expect(none).toContain(strings.empty);
    expect(mermaidOf(model, { ...containers, scopeId: 'nobody' }, strings)).toBeNull();
  });

  it('has the same report strings in both languages', () => {
    expect(Object.keys(es.architecture.report).sort()).toEqual(Object.keys(en.architecture.report).sort());
  });
});

describe('scenarios in the report', () => {
  const model = expensesModel();
  const scenario = {
    id: 's', viewpoint: 'C4', name: 'Save a coin', description: 'The\nmain case', traces: ['u'],
    steps: [
      { id: '1', sourceId: 'user', targetId: 'app', label: 'Adds a coin; now', technology: 'UI' },
      { id: '2', sourceId: 'app', targetId: 'user', label: '' },
      { id: '3', sourceId: 'app', targetId: 'gone', label: 'Lost' },
    ],
  };
  model.scenarios = { s: scenario };
  const report = architectureReport({
    projectName: 'Gastos', model, diagrams: [], traceNames: { u: 'Save money' }, decisions: { s: ['ADR-0002 Local first'] }, strings,
  });

  it('draws each as a sequence, people as actors, in the order of the steps', () => {
    expect(mermaidSequenceOf(model, scenario)).toBe([
      'sequenceDiagram',
      '  autonumber',
      `  actor p0 as ${model.elements.user.name}`,
      `  participant p1 as ${model.elements.app.name}`,
      '  p0->>p1: Adds a coin#59; now [UI]',
      '  p1->>p0: …',
    ].join('\n'));
  });

  it('lists the steps with what the scenario is about', () => {
    expect(report).toContain('## Scenarios\n\n### Save a coin\n\nThe main case\n\n```mermaid\nsequenceDiagram');
    expect(report).toContain(`1. **${model.elements.user.name} → ${model.elements.app.name}**: Adds a coin; now [UI]`);
    expect(report).toContain('Traces: Save money');
    expect(report).toContain('Decisions: ADR-0002 Local first');
  });

  it('draws nothing for a scenario without steps, and no section without scenarios', () => {
    expect(mermaidSequenceOf(model, { ...scenario, steps: [] })).toBeNull();
    expect(architectureReport({ projectName: 'T', model: expensesModel(), diagrams: [], strings })).not.toContain('## Scenarios');
  });
});
