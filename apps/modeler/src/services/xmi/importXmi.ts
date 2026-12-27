/** Opens a UML file of any tool: its elements into the model, and a diagram for each thing it describes. */
import i18n from 'i18next';
import { current, isDraft } from 'immer';
import type { DiagramView, SemanticModel } from '../../core/domain/vfs/vfs.types';
import { undoTransaction } from '../../core/undo/undoBridge';
import type { StoreMutation } from '../../core/undo/types';
import { useViewportControlStore } from '../../canvas/store/viewportControlStore';
import { draftFile } from '../../store/draftFile';
import { useVFSStore } from '../../store/project-vfs.store';
import { useToastStore } from '../../store/toast.store';
import { useWorkspaceStore } from '../../store/workspace.store';
import { extractDiagramModel } from '../../utils/extractDiagramModel';
import { arrangeDiagram } from '../layout/arrangeDiagram';
import { loadDagre } from '../layout/loadDagre';
import { ensureContext, findDiagramsFolderId, freeName, type OpenMode } from '../openFile/context';
import { placeElements, type Placement } from '../placing/placeElements';
import { ID_PREFIX } from './read/document';
import { readXmi, type ReadDiagram, type XmiContents } from './read/readXmi';

/** Long enough to read a list of what was left out. */
const READING_MS = 15000;

/** The text of a file in the encoding it says it is in: some tools do not write UTF-8. */
export function decodeXml(bytes: ArrayBuffer): string {
  const start = new Uint8Array(bytes.slice(0, 256));
  if (start[0] === 0xff && start[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (start[0] === 0xfe && start[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  const said = /<\?xml[^>]*encoding=["']([\w.:-]+)["']/.exec(String.fromCharCode(...start))?.[1];
  try {
    return new TextDecoder(said || 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

/** Points the references to other interactions at the diagrams they are now. */
function linkDiagrams(model: SemanticModel, fileOf: ReadonlyMap<string, string>): void {
  const nodes = useVFSStore.getState().project?.nodes ?? {};
  const known = (key: string | undefined) => (key ? fileOf.get(key) ?? (nodes[key] ? key : undefined) : undefined);
  for (const use of Object.values(model.interactionUses ?? {})) {
    const id = known(use.referencedDiagramId);
    if (id) use.referencedDiagramId = id;
    else delete use.referencedDiagramId;
  }
  for (const lifeline of Object.values(model.lifelines ?? {})) {
    const id = known(lifeline.decomposedAs);
    if (id) lifeline.decomposedAs = id;
    else delete lifeline.decomposedAs;
  }
}

type Dagre = Awaited<ReturnType<typeof loadDagre>>;

/** The drawing of a diagram, once its elements are in the model. */
function draw(dagre: Dagre, model: SemanticModel, { ids }: Placement, diagram: ReadDiagram, contents: XmiContents, diagramId: string): DiagramView {
  const own = (id: string) => ids.get(id) ?? id;
  return {
    diagramId,
    ...arrangeDiagram(dagre, model, {
      type: diagram.type,
      elementIds: [...new Set(diagram.elementIds.map(own))],
      notes: diagram.notes.map(({ text, about }) => ({ text, about: about.map(own) })),
      drawnIn: new Map([...contents.drawnIn].map(([id, holder]) => [own(id), own(holder)])),
    }),
  };
}

const plain = <T,>(value: T): T => (isDraft(value) ? current(value) : value);

/** What each diagram is called: the file names the only one, or all but those with a name of their own. */
function nameOf(diagram: ReadDiagram, contents: XmiContents, fileName: string): string {
  if (contents.diagrams.length === 1) return fileName;
  return diagram.name || `${fileName} - ${i18n.t(`diagramTypes.${diagram.type}`)}`;
}

function report(contents: XmiContents, matched: number, names: string[]): void {
  const added = new Set(contents.diagrams.flatMap((d) => d.elementIds)).size - matched;
  const left = [...contents.unread].map(([type, count]) => `${count} ${type}`).join(', ');
  const done = i18n.t('xmi.done', { count: names.length, added, matched });
  useToastStore.getState().show(left ? `${done} ${i18n.t('xmi.leftOut', { left })}` : done, left ? READING_MS : undefined);
}

/** @throws if the text is not XML, has nothing that can be drawn, or there is no project to add it to. */
export async function importXmi(text: string, fileName: string, mode: OpenMode): Promise<void> {
  // XMI 1.x is another format: reading it would only find nothing.
  if (/<XMI\b[^>]*\bxmi\.version\s*=\s*["']1\./.test(text)) throw new Error(i18n.t('xmi.oldVersion'));
  const contents = readXmi(text);
  if (contents.diagrams.length === 0) throw new Error(i18n.t('xmi.nothing'));
  ensureContext(mode, fileName);
  const dagre = await loadDagre();

  const standalone = mode === 'standalone';
  const parentId = standalone ? null : findDiagramsFolderId();
  const files = contents.diagrams.map((diagram) => {
    const name = freeName(nameOf(diagram, contents, fileName), parentId);
    return { diagram, name, id: useVFSStore.getState().createFile(parentId, name, diagram.type, '.luml', false, standalone) };
  });
  linkDiagrams(contents.model, new Map(files.flatMap(({ diagram, id }) => (diagram.key ? [[diagram.key, id] as const] : []))));

  const originalId = (id: string) => id.slice(ID_PREFIX.length);
  let matched = 0;
  if (standalone) {
    for (const { diagram, id } of files) {
      const drawn = { diagramId: id, nodes: diagram.elementIds.map((elementId) => ({ id: elementId, elementId, x: 0, y: 0 })), edges: [] };
      const part = extractDiagramModel(drawn, contents.model);
      undoTransaction({
        label: 'Import XMI', scope: id,
        mutations: [{
          store: 'vfs',
          mutate: (draft) => {
            const file = draftFile(draft, id);
            if (!file?.localModel) return;
            const placed = placeElements(file.localModel, part);
            file.content = draw(dagre, plain(file.localModel), placed, diagram, contents, id);
          },
        }],
      });
    }
  } else {
    let placed: Placement | undefined;
    let model: SemanticModel | undefined;
    undoTransaction({
      label: 'Import XMI', scope: 'global',
      mutations: [
        {
          store: 'model',
          mutate: (draft) => {
            if (!draft.model) return;
            placed = placeElements(draft.model, contents.model, originalId);
            model = plain(draft.model);
          },
        },
        {
          store: 'vfs',
          mutate: (draft) => {
            for (const { diagram, id } of files) {
              const file = draftFile(draft, id);
              if (file && placed && model) file.content = draw(dagre, model, placed, diagram, contents, id);
            }
          },
        },
      ] satisfies StoreMutation[],
    });
    matched = contents.diagrams.flatMap((d) => d.elementIds).filter((id) => placed?.matched.has(id)).length;
  }

  // The first one stays in front, and each is shown whole when it is opened.
  for (const { id } of [...files].reverse()) useWorkspaceStore.getState().openTab(id);
  useViewportControlStore.getState().fitWhenDrawn(files[0].id);
  report(contents, matched, files.map((f) => f.name));
}

export const importXmiFile = async (file: File, mode: OpenMode): Promise<void> =>
  importXmi(decodeXml(await file.arrayBuffer()), file.name.replace(/\.[^/.]+$/, ''), mode);
