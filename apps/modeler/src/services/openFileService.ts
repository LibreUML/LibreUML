/**
 * openFileService.ts
 *
 * Unified "Open File" routing for .luml and .xmi archives.
 *
 * ─── .luml routing ────────────────────────────────────────────────────────────
 *
 *   openLumlFile(file, mode) reads the ZIP manifest and branches:
 *
 *   exportType: "project"  → loadParsedProject() — replaces the workspace.
 *                            The chosen mode is ignored; a full project archive
 *                            always loads into a fresh workspace.
 *
 *   exportType: "diagram"  → injectDiagramIntoVFS() — safe injection.
 *                            mode === 'project'    : adds into current project
 *                            mode === 'standalone' : auto-scaffolds if needed
 *
 * ─── .xmi routing ─────────────────────────────────────────────────────────────
 *
 *   injectXmiIntoVFS(content, name, mode) — parses XMI and injects via the
 *   same mode logic as diagram injection.
 *
 * ─── Mode semantics ───────────────────────────────────────────────────────────
 *
 *   'project'    — diagram is placed inside the active project's "diagrams"
 *                  folder.  Throws if no project is loaded.
 *   'standalone' — diagram is added at root (isExternal: true).  If no project
 *                  exists a minimal scaffold is created automatically.
 */

import { parseLumlFile, loadParsedProject } from './projectIO.service';
import { getDiagramIOService } from './diagram';
import type { ParsedDiagram } from './diagram';
import type { OpenMode } from './openFile/context';
import { injectDiagram, injectDiagramIntoVFS } from './openFile/diagramInjection';

export type { OpenMode } from './openFile/context';
export { injectDiagramIntoVFS } from './openFile/diagramInjection';
export { injectXmiIntoVFS, injectUseCaseXmiIntoVFS } from './openFile/xmiInjection';

/**
 * Opens a .luml file, routing by its embedded exportType:
 *
 *   "project"  → loads the full workspace (mode is ignored)
 *   "diagram"  → injects the single diagram based on mode
 */
export async function openLumlFile(file: File, mode: OpenMode): Promise<void> {
  // New format path: DiagramIOService handles JSON v2.0 and legacy single-diagram ZIPs.
  // Only reading is allowed to fail over to the older parser: once something
  // has been written, trying again would import it twice.
  let parsed: ParsedDiagram | null = null;
  try {
    parsed = await getDiagramIOService().importDiagram(file);
  } catch {
    // Falls through to the legacy parser for full project ZIPs and v1 JSON
  }
  if (parsed) {
    // Files older than the type field are class diagrams.
    injectDiagram(parsed.view, parsed.model, parsed.name, parsed.diagramType ?? 'CLASS_DIAGRAM', mode);
    return;
  }

  // Legacy path: handles full project ZIPs and very old v1 JSON format
  const result = await parseLumlFile(file);

  if (result.exportType === 'project') {
    loadParsedProject(result.project);
  } else {
    await injectDiagramIntoVFS(
      result.view,
      result.partialModel,
      result.name,
      mode,
    );
  }
}
