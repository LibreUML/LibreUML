/**
 * Mermaid text, cut into the statements of each diagram it holds. Accepts a
 * bare diagram or a Markdown document with ```mermaid blocks, which is how an
 * AI hands one over.
 */
import type { DiagramView, SemanticModel } from '../../core/domain/vfs/vfs.types';

export type MermaidKind = 'sequence' | 'class' | 'unsupported';

export interface Statement {
  text: string;
  /** Its line in the text that was given, from 1. */
  line: number;
}

export interface MermaidSource {
  kind: MermaidKind;
  /** The word it opens with, as written. */
  keyword: string;
  title?: string;
  statements: Statement[];
}

/** Why something in the text is not in the diagram; the reasons are translation keys. */
export type SkipReason =
  | 'unreadable' | 'styling' | 'interaction' | 'box' | 'background' | 'emptyBlock'
  | 'arrowHead' | 'participantType' | 'destroyedSender' | 'enumMember' | 'secondHead' | 'cardinality';

export interface Skipped extends Statement { reason: SkipReason }

/** One diagram read from Mermaid, with ids of its own: nothing of the workspace is in it. */
export interface MermaidDiagram {
  type: 'SEQUENCE_DIAGRAM' | 'CLASS_DIAGRAM';
  title?: string;
  model: SemanticModel;
  view: DiagramView;
  skipped: Skipped[];
}

const NAMED: Record<string, string> = {
  quot: '"', amp: '&', lt: '<', gt: '>', apos: "'", nbsp: ' ', infin: '∞', hearts: '♥', semi: ';', num: '#',
};

/** Text as it reads: Mermaid's `#59;` and HTML entities decoded, tags dropped. */
export function plainText(text: string, lineBreak = ' '): string {
  return text
    .replace(/<br\s*\/?>/gi, lineBreak)
    .replace(/\\n/g, lineBreak)
    .replace(/[#&]#?(\w+);/g, (whole, code: string) => {
      const point = Number(code);
      return NAMED[code] ?? (Number.isInteger(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole);
    })
    .trim();
}

const KINDS: [RegExp, MermaidKind][] = [
  [/^sequenceDiagram\b/, 'sequence'],
  [/^classDiagram(-v2)?\b/, 'class'],
];

function readDiagram(lines: string[], firstLine: number): MermaidSource | null {
  let at = 0;
  let title: string | undefined;
  const skipBlank = () => { while (at < lines.length && !lines[at].trim()) at += 1; };
  skipBlank();
  if (lines[at]?.trim() === '---') {
    for (at += 1; at < lines.length && lines[at].trim() !== '---'; at += 1) {
      const named = /^title:\s*(.+)$/.exec(lines[at].trim());
      if (named) title = named[1].replace(/^(["'])(.*)\1$/, '$2');
    }
    at += 1;
  }

  let head: { kind: MermaidKind; keyword: string } | undefined;
  const statements: Statement[] = [];
  for (; at < lines.length; at += 1) {
    const raw = lines[at].trim();
    if (!raw || raw.startsWith('%%')) continue;
    // A semicolon ends a statement, unless it closes an entity such as #59;
    for (const part of raw.split(/(?<![#&]#?\w{1,8});/)) {
      let text = part.trim();
      if (!text) continue;
      if (!head) {
        const keyword = /^[\w-]+/.exec(text)?.[0] ?? '';
        head = { keyword, kind: KINDS.find(([shape]) => shape.test(text))?.[1] ?? 'unsupported' };
        text = text.slice(keyword.length).trim();
        if (!text) continue;
      }
      const named = /^title\s*:?\s+(.+)$/i.exec(text);
      if (named && head.kind === 'sequence' && !title) { title = named[1]; continue; }
      if (/^acc(Title|Descr)\b/.test(text)) continue;
      statements.push({ text, line: firstLine + at });
    }
  }
  return head ? { ...head, title: title && plainText(title), statements } : null;
}

/** Every diagram in the text, in order. */
export function readMermaid(text: string): MermaidSource[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const blocks: { lines: string[]; firstLine: number }[] = [];
  let open: { lines: string[]; firstLine: number; fence: string } | null = null;
  lines.forEach((line, i) => {
    if (open) {
      if (line.trim().startsWith(open.fence)) open = null;
      else open.lines.push(line);
      return;
    }
    const fence = /^\s*(`{3,}|~{3,})\s*mermaid\b/i.exec(line);
    if (!fence) return;
    open = { lines: [], firstLine: i + 2, fence: fence[1] };
    blocks.push(open);
  });
  const found = blocks.length > 0 ? blocks : [{ lines, firstLine: 1 }];
  return found.flatMap((block) => readDiagram(block.lines, block.firstLine) ?? []);
}

export function emptyModel(): SemanticModel {
  const now = Date.now();
  return {
    id: crypto.randomUUID(), name: 'mermaid', version: '1.0.0',
    packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {}, attributes: {}, operations: {},
    actors: {}, useCases: {}, activityNodes: {}, objectInstances: {}, components: {}, nodes: {}, artifacts: {},
    relations: {}, createdAt: now, updatedAt: now,
  };
}
