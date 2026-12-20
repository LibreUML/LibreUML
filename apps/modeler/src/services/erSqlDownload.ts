/**
 * Browser download of the SQL script for one ER diagram (the generator itself
 * stays pure in erSqlDdlExporter).
 */
import type { DiagramView, SemanticModel } from '../core/domain/vfs/vfs.types';
import { generateErSql } from './erSqlDdlExporter';

export function downloadErSql(model: SemanticModel, view: DiagramView, fileName: string): void {
  const sql = generateErSql(model, {
    elementIds: new Set(view.nodes.map((n) => n.elementId).filter(Boolean)),
    title: fileName,
  });
  const url = URL.createObjectURL(new Blob([sql], { type: 'application/sql;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileName}.sql`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
