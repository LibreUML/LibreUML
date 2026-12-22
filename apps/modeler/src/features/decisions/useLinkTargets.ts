import { useMemo } from 'react';
import { useModelStore } from '../../store/model.store';
import { useVFSStore } from '../../store/project-vfs.store';
import { listLinkTargets, targetsByKey } from './linkTargets';

/** The linkable things of the open project, kept current. */
export function useLinkTargets() {
  const model = useModelStore((s) => s.model);
  const files = useVFSStore((s) => s.project?.nodes);
  return useMemo(() => {
    const list = listLinkTargets(model, files);
    return { list, byKey: targetsByKey(list) };
  }, [model, files]);
}
