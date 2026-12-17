import { SCHEMA_VERSION, type SceneDoc, type SceneMeta } from './types';

export const EXPORT_FORMAT = 'drawizz.scene';

export function serializeScene(doc: SceneDoc): string {
  return JSON.stringify({ ...doc, updatedAt: new Date().toISOString() }, null, 2);
}

export function serializeBundle(scenes: SceneDoc[]): string {
  return JSON.stringify(
    {
      kind: 'drawizz.bundle',
      format: EXPORT_FORMAT,
      version: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      app: 'Drawizz',
      scenes,
    },
    null,
    2,
  );
}

export function sceneMetaOf(doc: SceneDoc): SceneMeta {
  return {
    id: doc.id,
    name: doc.name,
    updatedAt: doc.updatedAt,
    elementCount: doc.order.length,
    isSample: doc.isSample,
  };
}

export function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'board';
}

export function timestampForFile(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

export function exportFileName(doc: SceneDoc, ext: 'drawizz' | 'svg' | 'png'): string {
  return `drawizz-${slugify(doc.name)}-${timestampForFile()}.${ext}`;
}

export const AUTOSAVE_DELAY_MS = 700;
