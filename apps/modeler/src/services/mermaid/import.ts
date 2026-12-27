/** Mermaid text into diagrams of the workspace, each with its model. */
import i18n from 'i18next';
import { undoTransaction } from '../../core/undo/undoBridge';
import { useModelStore } from '../../store/model.store';
import { useVFSStore } from '../../store/project-vfs.store';
import { useWorkspaceStore } from '../../store/workspace.store';
import { useToastStore } from '../../store/toast.store';
import { useViewportControlStore } from '../../canvas/store/viewportControlStore';
import { draftFile } from '../../store/draftFile';
import { ensureContext, findDiagramsFolderId, type OpenMode } from '../openFile/context';
import { readClasses } from './classes';
import { placeInModel, type Placed } from './intoModel';
import { readSequence } from './sequence';
import { readMermaid, type MermaidDiagram, type Skipped } from './source';

export interface MermaidReport {
  /** Name of each diagram made. */
  diagrams: string[];
  added: number;
  matched: number;
  /** Lines that are not in the diagrams. */
  skipped: Skipped[];
  /** Diagrams of a kind that cannot be read yet, by the word they open with. */
  unsupported: string[];
}

function freeName(name: string, parentId: string | null): string {
  const taken = new Set(Object.values(useVFSStore.getState().project?.nodes ?? {})
    .filter((n) => n.parentId === parentId).map((n) => n.name));
  let free = name;
  for (let i = 2; taken.has(free); i += 1) free = `${name} ${i}`;
  return free;
}

const isEmpty = (diagram: MermaidDiagram) => diagram.view.nodes.length === 0;

function makeDiagram(diagram: MermaidDiagram, name: string, mode: OpenMode): { name: string; placed: Placed } {
  const standalone = mode === 'standalone';
  const parentId = standalone ? null : findDiagramsFolderId();
  const own = freeName(name, parentId);
  const fileId = useVFSStore.getState().createFile(parentId, own, diagram.type, '.luml', false, standalone);

  let placed!: Placed;
  // The model and the drawing arrive, and leave, together.
  undoTransaction({
    label: 'Import Mermaid', scope: standalone ? fileId : 'global',
    mutations: [
      ...(standalone ? [] : [{ store: 'model' as const, mutate: (draft: { model: Parameters<typeof placeInModel>[0] | null }) => {
        if (draft.model) placed = placeInModel(draft.model, diagram);
      } }]),
      {
        store: 'vfs',
        mutate: (draft) => {
          const file = draftFile(draft, fileId);
          if (!file) return;
          if (standalone) placed = placeInModel(file.localModel!, diagram);
          file.content = { ...placed.view, diagramId: fileId };
        },
      },
    ],
  });
  useWorkspaceStore.getState().openTab(fileId);
  useViewportControlStore.getState().fitWhenDrawn(fileId);
  return { name: own, placed };
}

export interface ImportOptions {
  mode: OpenMode;
  /** What the user calls it: wins over the title written in the text. */
  name?: string;
  /** What to call it when nobody said, such as the name of the file. */
  fallback?: string;
}

/** An empty report means there was no diagram in the text. */
export async function importMermaid(text: string, options: ImportOptions): Promise<MermaidReport> {
  const report: MermaidReport = { diagrams: [], added: 0, matched: 0, skipped: [], unsupported: [] };
  const diagrams: MermaidDiagram[] = [];
  for (const source of readMermaid(text)) {
    if (source.kind === 'unsupported') { report.unsupported.push(source.keyword); continue; }
    const diagram = source.kind === 'sequence' ? readSequence(source) : await readClasses(source);
    report.skipped.push(...diagram.skipped);
    if (!isEmpty(diagram)) diagrams.push(diagram);
  }
  if (diagrams.length === 0) return report;

  const given = options.name?.trim();
  const fallback = given || options.fallback || i18n.t('mermaid.defaultName');
  ensureContext(options.mode, fallback);
  if (!useModelStore.getState().model) return report;
  for (const diagram of diagrams) {
    const { name, placed } = makeDiagram(diagram, (diagrams.length === 1 && given) || diagram.title || fallback, options.mode);
    report.diagrams.push(name);
    report.added += placed.added;
    report.matched += placed.matched;
  }
  useToastStore.getState().show(i18n.t('mermaid.done', { count: report.diagrams.length, added: report.added, matched: report.matched }));
  return report;
}
