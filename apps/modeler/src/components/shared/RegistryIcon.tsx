import { createElement } from 'react';
import { getIconComponent } from '../../core/registry/icon-map';

/** The icon a tool registry names, or nothing when it names none we have. */
export default function RegistryIcon({ name, className }: { name: string; className?: string }) {
  const icon = getIconComponent(name);
  return icon ? createElement(icon, { className }) : null;
}
