/**
 * The register as Markdown: one file per sealed record, an index, the pictures,
 * and a story draft. Pure: text in, text out. Headings come from the caller so
 * the language is chosen at export time; what the user wrote is never altered.
 */
import { isSealIntact } from './seal';
import { decisionRef } from './validate';
import type { Decision, DecisionRegister } from './types';

export interface DocStrings {
  context: string;
  decision: string;
  alternatives: string;
  consequences: string;
  appliesTo: string;
  diagrams: string;
  decided: string;
  status: string;
  accepted: string;
  /** `{ref}` is replaced. */
  supersededBy: string;
  supersedes: string;
  altered: string;
  indexTitle: string;
  indexRules: string;
  colTitle: string;
  storyNotice: string;
  storyHeading: string;
  storyHook: string;
  storyDecided: string;
  storyRejected: string;
  storyPrice: string;
  storyClosing: string;
  storyData: string;
  storyDatum: string;
  storyValue: string;
  storyRecords: string;
  storyDates: string;
  storyAffects: string;
  storyBefore: string;
  storyCheckFacts: string;
  storyCheckState: string;
  storyCheckVoice: string;
}

export interface ExportFile {
  path: string;
  content: string;
}

/** Records that are part of history; drafts are not exported. */
export function sealedRecords(reg: DecisionRegister): Decision[] {
  return Object.values(reg.decisions)
    .filter((d) => d.status !== 'DRAFT')
    .sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
}

export function slug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '');
}

/** The calendar day where the user is, not in UTC. */
export function isoDay(time: number): string {
  const d = new Date(time);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

const padded = (d: Decision) => String(d.number ?? 0).padStart(4, '0');

/** `0007-keep-it-local`, unique even if two records carry the same number. */
function fileNames(records: readonly Decision[]): Map<string, string> {
  const used = new Set<string>();
  const out = new Map<string, string>();
  for (const d of records) {
    const base = [padded(d), slug(d.title)].filter(Boolean).join('-');
    let name = base;
    for (let i = 2; used.has(name); i++) name = `${base}-${i}`;
    used.add(name);
    out.set(d.id, name);
  }
  return out;
}

function statusOf(d: Decision, reg: DecisionRegister, s: DocStrings): string {
  const by = d.supersededBy ? reg.decisions[d.supersededBy] : undefined;
  return by ? s.supersededBy.replace('{ref}', decisionRef(by)) : s.accepted;
}

function record(d: Decision, reg: DecisionRegister, s: DocStrings, tag: string, name: string): ExportFile[] {
  const status = statusOf(d, reg, s);
  const old = d.supersedes ? reg.decisions[d.supersedes] : undefined;
  const images: ExportFile[] = d.snapshots.map((shot, i) => ({
    path: `images/${name}-${i + 1}${slug(shot.name) ? `-${slug(shot.name)}` : ''}.svg`,
    content: shot.svg,
  }));

  const blocks = [
    `---\ntags: [${tag}, adr]\ntype: adr\nstatus: ${status}\n---`,
    `# ${decisionRef(d)} — ${d.title.trim()}`,
    `${s.decided}: ${isoDay(d.decidedAt ?? 0)} · ${s.status}: **${status}**`,
  ];
  if (old) blocks.push(s.supersedes.replace('{ref}', decisionRef(old)));
  if (!isSealIntact(d)) blocks.push(`> ⚠ ${s.altered}`);
  for (const field of ['context', 'decision', 'alternatives', 'consequences'] as const) {
    if (d[field].trim()) blocks.push(`## ${s[field]}`, d[field].trim());
  }
  if (d.links.length > 0) {
    blocks.push(`## ${s.appliesTo}`, d.links.map((l) => `- ${l.label}`).join('\n'));
  }
  if (images.length > 0) {
    blocks.push(`## ${s.diagrams}`, d.snapshots.map((shot, i) => `![${shot.name.replace(/[[\]]/g, '')}](${images[i].path})`).join('\n\n'));
  }
  return [{ path: `${name}.md`, content: `${blocks.join('\n\n')}\n` }, ...images];
}

/** `README.md` plus one file per sealed record and its pictures. */
export function exportRegister(reg: DecisionRegister, s: DocStrings, projectName: string): ExportFile[] {
  const records = sealedRecords(reg);
  const names = fileNames(records);
  const tag = slug(projectName) || 'project';
  const cell = (text: string) => text.trim().replace(/\|/g, '\\|');

  const index = [
    `---\ntags: [${tag}, adr, index]\ntype: index\n---`,
    `# ${projectName} — ${s.indexTitle}`,
    s.indexRules,
    [
      `| ADR | ${s.colTitle} | ${s.status} | ${s.decided} |`,
      '|---|---|---|---|',
      ...records.map(
        (d) => `| [${padded(d)}](${names.get(d.id)}.md) | ${cell(d.title)} | ${statusOf(d, reg, s)} | ${isoDay(d.decidedAt ?? 0)} |`,
      ),
    ].join('\n'),
  ];

  return [
    { path: 'README.md', content: `${index.join('\n\n')}\n` },
    ...records.flatMap((d) => record(d, reg, s, tag, names.get(d.id)!)),
  ];
}

/**
 * A post to start from: what forced each decision, what was chosen and what it
 * cost, then the facts that back it. The opening and the lesson are left for
 * the author; nothing is published.
 */
export function storyDraft(reg: DecisionRegister, ids: readonly string[], s: DocStrings): string {
  const chosen = sealedRecords(reg).filter((d) => ids.includes(d.id));
  if (chosen.length === 0) return '';

  const blocks = [`> ${s.storyNotice}`, `## ${s.storyHeading}`, `**${s.storyHook}**`];
  for (const d of chosen) {
    blocks.push(`**${d.title.trim()}**`, d.context.trim(), `${s.storyDecided} ${d.decision.trim()}`);
    if (d.alternatives.trim()) blocks.push(`${s.storyRejected} ${d.alternatives.trim()}`);
    if (d.consequences.trim()) blocks.push(`${s.storyPrice} ${d.consequences.trim()}`);
  }
  blocks.push(s.storyClosing);

  const days = chosen.map((d) => isoDay(d.decidedAt ?? 0)).sort();
  const affected = [...new Set(chosen.flatMap((d) => d.links.map((l) => l.label)))];
  const rows = [
    [s.storyRecords, chosen.map(decisionRef).join(', ')],
    [s.storyDates, days[0] === days[days.length - 1] ? days[0] : `${days[0]} – ${days[days.length - 1]}`],
  ];
  if (affected.length > 0) rows.push([s.storyAffects, affected.join(', ')]);
  blocks.push(
    `## ${s.storyData}`,
    [`| ${s.storyDatum} | ${s.storyValue} |`, '|---|---|', ...rows.map(([k, v]) => `| ${k} | ${v.replace(/\|/g, '\\|')} |`)].join('\n'),
    `## ${s.storyBefore}`,
    [s.storyCheckFacts, s.storyCheckState, s.storyCheckVoice].map((c) => `- [ ] ${c}`).join('\n'),
  );
  return `${blocks.join('\n\n')}\n`;
}
