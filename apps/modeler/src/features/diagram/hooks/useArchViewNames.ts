import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useModelStore } from '../../../store/model.store';
import { useVFSStore } from '../../../store/project-vfs.store';
import type { DiagramView, VFSFile } from '../../../core/domain/vfs/vfs.types';
import { planViewRenames } from './controllers/architectureViews';

/**
 * Keeps the name of each level diagram saying what it shows. It is derived from
 * the model, so it is not an undo step: undoing a rename brings the name back.
 */
export function useArchViewNames(): void {
  const nodes = useVFSStore((s) => s.project?.nodes);
  const model = useModelStore((s) => s.model);
  const language = useTranslation().i18n.language;

  useEffect(() => {
    if (!nodes || !model) return;
    for (const { fileId, name } of planViewRenames(nodes, model)) {
      const { project, updateNode } = useVFSStore.getState();
      const content = (project?.nodes[fileId] as VFSFile | undefined)?.content as DiagramView | undefined;
      if (content) updateNode(fileId, { name, content: { ...content, archAutoName: name } });
    }
  }, [nodes, model, language]);
}
