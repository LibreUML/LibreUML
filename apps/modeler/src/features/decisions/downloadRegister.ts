import JSZip from 'jszip';
import { exportRegister, slug } from '../../core/decisions/markdown';
import type { DocStrings } from '../../core/decisions/markdown';
import type { DecisionRegister } from '../../core/decisions';

function save(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadText(text: string, fileName: string): void {
  save(new Blob([text], { type: 'text/markdown;charset=utf-8' }), fileName);
}

export function zipRegister(reg: DecisionRegister, strings: DocStrings, projectName: string): JSZip {
  const zip = new JSZip();
  for (const file of exportRegister(reg, strings, projectName)) zip.file(file.path, file.content);
  return zip;
}

export async function downloadRegister(reg: DecisionRegister, strings: DocStrings, projectName: string): Promise<void> {
  const blob = await zipRegister(reg, strings, projectName).generateAsync({ type: 'blob' });
  save(blob, `${slug(projectName) || 'project'}-adr.zip`);
}
