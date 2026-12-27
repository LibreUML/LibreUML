import { canMovePackage, cleanPath, ensurePackage, lastPart, movePackage, moveToPackage, packageAt } from '../../core/domain/vfs/packages';
import { elementName } from './removeElement';
import { touch, type OpsContext } from './context';

export function packageOps({ commit, read }: OpsContext) {
  return {
    /** Adds the package at that path, and those above it. Returns false when there was one. */
    addPackage: (path: string): boolean => {
      const model = read();
      const name = cleanPath(path);
      if (!model || !name || packageAt(model, name)) return false;
      commit(`Add Package: ${name}`, (draft) => {
        ensurePackage(draft, name);
        touch(draft);
      });
      return true;
    },

    /** Renames or moves a package, with all it holds. Returns false when it cannot take that path. */
    movePackage: (id: string, path: string): boolean => {
      const model = read();
      if (!model || !canMovePackage(model, id, path)) return false;
      commit(`Rename Package: ${lastPart(cleanPath(path))}`, (draft) => {
        movePackage(draft, id, path);
        touch(draft);
      });
      return true;
    },

    /** Puts a classifier or a package inside a package, or at the top without one. */
    setElementPackage: (elementId: string, packageName: string | undefined) => {
      const model = read();
      const name = (model && elementName(model, elementId)) ?? elementId;
      commit(`Move ${lastPart(name)} to Package: ${packageName ?? 'default'}`, (draft) => {
        if (moveToPackage(draft, elementId, packageName)) touch(draft);
      });
    },
  };
}
