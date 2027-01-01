/** Which of the project's diagrams draws each element, for the explorer's folders. */
import { isDiagramView } from '../../../hooks/useVFSCanvasController';
import type { LibreUMLProject, SemanticModel, VFSFile, VFSFolder } from '../../../../../core/domain/vfs/vfs.types';

export interface DiagramFolder<T> {
  /** Null for what no diagram draws. */
  fileId: string | null;
  name: string;
  elements: T[];
}

/** A diagram's name, with its folders when asked for. */
function nameOf(project: LibreUMLProject, file: VFSFile, withPath: boolean): string {
  const parts = [file.name.replace(/\.[^.]+$/, '')];
  let parent = withPath ? file.parentId : null;
  while (parent) {
    const folder = project.nodes[parent] as VFSFolder | undefined;
    if (!folder) break;
    parts.unshift(folder.name);
    parent = folder.parentId;
  }
  return parts.join('/');
}

/** The project's diagrams by name, each with the ids of the elements it draws. */
function drawings(project: LibreUMLProject, model: SemanticModel) {
  const files = Object.values(project.nodes).filter(
    (n): n is VFSFile => n.type === 'FILE' && !n.standalone && isDiagramView(n.content),
  );
  const shared = new Set(files.map((f) => nameOf(project, f, false)).filter((n, i, all) => all.indexOf(n) !== i));
  return files
    .map((file) => {
      const drawn = isDiagramView(file.content) ? file.content.nodes : [];
      // A lifeline or a swimlane draws the actor or class it stands for.
      const shows = new Set(drawn.flatMap(({ elementId }) => [
        elementId,
        model.lifelines?.[elementId]?.represents,
        model.activityPartitions?.[elementId]?.representsId,
      ]));
      const name = nameOf(project, file, false);
      return { fileId: file.id, name: shared.has(name) ? nameOf(project, file, true) : name, shows };
    })
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** Elements under every diagram that draws them; the ones none draws come last. */
export function groupByDiagram<T extends { id: string }>(
  elements: T[],
  project: LibreUMLProject,
  model: SemanticModel,
  undrawnName: string,
): DiagramFolder<T>[] {
  const all = drawings(project, model);
  const folders: DiagramFolder<T>[] = all.map(({ fileId, name, shows }) => (
    { fileId, name, elements: elements.filter((e) => shows.has(e.id)) }
  ));
  folders.push({ fileId: null, name: undrawnName, elements: elements.filter((e) => !all.some((d) => d.shows.has(e.id))) });
  return folders.filter((f) => f.elements.length > 0);
}
