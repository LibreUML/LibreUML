import type { SemanticModel } from '../../core/domain/vfs/vfs.types';
import { getPackageHierarchy } from '../../utils/packageHelpers';
import { touch, type OpsContext } from './context';

/** Registers a dotted package name and every package above it. */
export function registerPackage(model: SemanticModel, packageName: string | undefined): void {
  if (!packageName) return;
  if (!model.packageNames) model.packageNames = [];
  for (const name of getPackageHierarchy(packageName)) {
    if (!model.packageNames.includes(name)) model.packageNames.push(name);
  }
}

export function packageOps({ commit, read }: OpsContext) {
  return {
    addPackageName: (name: string) => {
      commit(`Add Package: ${name}`, (model) => {
        if (!model.packageNames) model.packageNames = [];
        if (!model.packageNames.includes(name)) {
          model.packageNames.push(name);
          touch(model);
        }
      });
    },

    removePackageName: (name: string) => {
      commit(`Remove Package: ${name}`, (model) => {
        if (!model.packageNames) return;
        model.packageNames = model.packageNames.filter((n) => n !== name);
        touch(model);
      });
    },

    setElementPackage: (elementId: string, packageName: string | undefined) => {
      const current = read();
      const element = current?.classes[elementId] ?? current?.interfaces[elementId] ?? current?.enums[elementId];
      commit(`Move ${element?.name ?? elementId} to Package: ${packageName ?? 'default'}`, (model) => {
        registerPackage(model, packageName);
        const target = model.classes[elementId] ?? model.interfaces[elementId] ?? model.enums[elementId];
        if (!target) return;
        target.packageName = packageName;
        touch(model);
      });
    },

    /**
     * Renames a package that was promoted to the canvas (IRPackage) in place.
     * add/removePackageName only touch the flat name registry, so renaming a
     * promoted package through it leaves the drawn one behind as a ghost.
     */
    renamePackageElement: (packageId: string, newName: string) => {
      const trimmed = newName.trim();
      if (!trimmed) return;
      const existing = read()?.packages?.[packageId];
      if (!existing || trimmed === existing.name) return;
      const oldName = existing.name;

      commit(`Rename Package: ${trimmed}`, (model) => {
        const pkg = model.packages?.[packageId];
        if (!pkg) return;
        pkg.name = trimmed;

        // Direct members carry the name they were dropped under, so their last
        // segment follows the rename. Members of nested sub-packages carry an
        // ancestor prefix that cannot be resolved from here.
        const rewrite = (name: string | undefined): string | undefined => {
          if (!name) return name;
          const segments = name.split('.');
          if (segments[segments.length - 1] !== oldName) return name;
          segments[segments.length - 1] = trimmed;
          return segments.join('.');
        };
        for (const id of [...pkg.classIds, ...pkg.interfaceIds, ...pkg.enumIds]) {
          const member = model.classes[id] ?? model.interfaces[id] ?? model.enums[id];
          if (member) member.packageName = rewrite(member.packageName);
        }
        touch(model);
      });
    },
  };
}
