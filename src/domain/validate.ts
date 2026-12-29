import { z } from 'zod';
import { t } from '../i18n';
import { createId } from './factory';
import { textBox } from './textLayout';
import { FORMULA_MAX_LENGTH, formulaSize } from './formula';
import { isSafeColor } from './color';
import { isSafeImageSrc } from './image';
import { convertExcalidraw, looksLikeExcalidraw } from './excalidraw';
import { LIMITS, SCHEMA_VERSION, type Element, type SceneDoc } from './types';

export { isSafeColor } from './color';

const MAX_COORD = 1_000_000;
const MAX_POINTS = 5000;
/** Room for a board filled with `LIMITS.maxElements` pen strokes of a hundred points each. */
const MAX_TOTAL_POINTS = 500_000;

const colorSchema = z.string().refine(isSafeColor, { message: 'must be a plain CSS color' });

const styleSchema = z.object({
  stroke: colorSchema,
  fill: colorSchema,
  strokeWidth: z.number().finite().min(0).max(64),
  roughness: z.enum(['clean', 'sketch']),
  opacity: z.number().finite().min(0).max(1),
  strokeStyle: z.enum(['solid', 'dashed', 'dotted']).optional(),
});

const alignSchema = z.enum(['left', 'center', 'right']);
const angleSchema = z
  .number()
  .finite()
  .min(-Math.PI * 2)
  .max(Math.PI * 2);

const baseShape = {
  id: z
    .string()
    .min(1)
    .max(120)
    .regex(/^[A-Za-z0-9_-]+$/, 'invalid id'),
  x: z.number().finite().min(-MAX_COORD).max(MAX_COORD),
  y: z.number().finite().min(-MAX_COORD).max(MAX_COORD),
  angle: angleSchema,
  style: styleSchema,
  locked: z.boolean(),
  hidden: z.boolean().optional(),
  layerName: z.string().max(100).optional(),
  groupId: z
    .string()
    .min(1)
    .max(120)
    .regex(/^[A-Za-z0-9_-]+$/, 'invalid id')
    .optional(),
};

const labelSchema = z.object({
  text: z.string().max(LIMITS.maxTextLength),
  fontSize: z.number().finite().min(6).max(200),
  align: alignSchema.optional(),
  fontFamily: z.enum(['sans', 'serif', 'hand', 'mono']).optional(),
});

const pointSchema = z.object({
  x: z.number().finite().min(-MAX_COORD).max(MAX_COORD),
  y: z.number().finite().min(-MAX_COORD).max(MAX_COORD),
});

const bindingSchema = z.object({
  elementId: z.string().min(1).max(120),
  anchor: z.enum(['auto', 'top', 'right', 'bottom', 'left']),
  gap: z.number().finite().min(0).max(64),
});

const shapeElementSchema = z.object({
  ...baseShape,
  type: z.enum(['rectangle', 'ellipse', 'diamond', 'star', 'polygon', 'pyramid']),
  w: z.number().finite().min(0).max(MAX_COORD),
  h: z.number().finite().min(0).max(MAX_COORD),
  sides: z.number().int().min(3).max(16).optional(),
  rows: z.array(z.string().max(80)).min(2).max(8).optional(),
  label: labelSchema.optional(),
});

const textElementSchema = z.object({
  ...baseShape,
  type: z.literal('text'),
  w: z.number().finite().min(0).max(MAX_COORD),
  h: z.number().finite().min(0).max(MAX_COORD),
  text: z.string().max(LIMITS.maxTextLength),
  fontSize: z.number().finite().min(6).max(200),
  fontFamily: z.enum(['sans', 'serif', 'hand', 'mono']),
  align: alignSchema,
  wrap: z.boolean().optional(),
});

const formulaElementSchema = z.object({
  ...baseShape,
  type: z.literal('formula'),
  w: z.number().finite().min(0).max(MAX_COORD),
  h: z.number().finite().min(0).max(MAX_COORD),
  source: z.string().min(1).max(FORMULA_MAX_LENGTH),
  spoken: z.string().max(FORMULA_MAX_LENGTH).optional(),
  fontSize: z.number().finite().min(6).max(200),
});

const linearElementSchema = z.object({
  ...baseShape,
  type: z.enum(['arrow', 'line']),
  w: z.number().finite().min(-MAX_COORD).max(MAX_COORD),
  h: z.number().finite().min(-MAX_COORD).max(MAX_COORD),
  points: z.array(pointSchema).min(2).max(MAX_POINTS),
  startBinding: bindingSchema.optional(),
  endBinding: bindingSchema.optional(),
  arrowhead: z.enum(['none', 'end', 'both']),
  elbow: z.enum(['v', 'h']).optional(),
  label: z
    .object({
      text: z.string().max(LIMITS.maxTextLength),
      fontSize: z.number().finite().min(6).max(200),
      fontFamily: z.enum(['sans', 'serif', 'hand', 'mono']).optional(),
    })
    .optional(),
});

const freehandElementSchema = z.object({
  ...baseShape,
  type: z.literal('freehand'),
  w: z.number().finite().min(0).max(MAX_COORD),
  h: z.number().finite().min(0).max(MAX_COORD),
  points: z.array(pointSchema).min(1).max(MAX_POINTS),
});

const cropSchema = z.object({
  x: z.number().finite().min(-MAX_COORD).max(MAX_COORD),
  y: z.number().finite().min(-MAX_COORD).max(MAX_COORD),
  w: z.number().finite().positive().max(MAX_COORD),
  h: z.number().finite().positive().max(MAX_COORD),
  naturalW: z.number().finite().positive().max(MAX_COORD),
  naturalH: z.number().finite().positive().max(MAX_COORD),
});

const imageElementSchema = z.object({
  ...baseShape,
  type: z.literal('image'),
  w: z.number().finite().min(1).max(MAX_COORD),
  h: z.number().finite().min(1).max(MAX_COORD),
  src: z
    .string()
    .min(1)
    .max(LIMITS.maxImageSrc)
    .refine(isSafeImageSrc, { message: 'must be an embedded image data URL' }),
  crop: cropSchema.optional(),
});

const elementSchema = z.discriminatedUnion('type', [
  shapeElementSchema,
  textElementSchema,
  formulaElementSchema,
  linearElementSchema,
  freehandElementSchema,
  imageElementSchema,
]);

const viewportSchema = z.object({
  x: z
    .number()
    .finite()
    .min(-MAX_COORD * 4)
    .max(MAX_COORD * 4),
  y: z
    .number()
    .finite()
    .min(-MAX_COORD * 4)
    .max(MAX_COORD * 4),
  zoom: z.number().finite().min(LIMITS.minZoom).max(LIMITS.maxZoom),
});

const sceneSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(LIMITS.maxNameLength),
  createdAt: z.string().min(1).max(40),
  updatedAt: z.string().min(1).max(40),
  isSample: z.boolean().optional(),
  elements: z.record(z.string().min(1).max(120), elementSchema),
  order: z.array(z.string().min(1).max(120)).max(LIMITS.maxElements),
  appState: z
    .object({
      viewport: viewportSchema,
      grid: z.boolean(),
      snap: z.boolean(),
    })
    .optional(),
});

export interface ValidationSuccess {
  ok: true;
  doc: SceneDoc;
}

export interface ValidationFailure {
  ok: false;
  issues: string[];
}

export type ValidationResult = ValidationSuccess | ValidationFailure;

export function sanitizeName(raw: string): string {
  const cleaned = stripControlCharacters(raw)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LIMITS.maxNameLength);
  return cleaned;
}

function stripControlCharacters(value: string): string {
  let out = '';
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code > 31 && code !== 127) out += char;
  }
  return out;
}

export function validateName(raw: string): string | null {
  const collapsed = stripControlCharacters(raw).replace(/\s+/g, ' ').trim();
  if (collapsed.length === 0) return t('validation.nameEmpty');
  if (collapsed.length > LIMITS.maxNameLength) {
    return t('validation.nameTooLong', { max: LIMITS.maxNameLength });
  }
  return null;
}

function humanizeMessage(message: string): string {
  const required = message.match(/^Invalid input: expected .+, received undefined$/);
  if (required) return t('validation.required');
  const tooLong = message.match(/^Too big: expected string to have <=(\d+) characters$/);
  if (tooLong) return t('validation.tooLong', { max: tooLong[1] ?? '' });
  const tooSmallNumber = message.match(/^Too small: expected number to be >=(-?[\d.]+)$/);
  if (tooSmallNumber) return t('validation.min', { min: tooSmallNumber[1] ?? '' });
  const tooBigNumber = message.match(/^Too big: expected number to be <=(-?[\d.]+)$/);
  if (tooBigNumber) return t('validation.max', { max: tooBigNumber[1] ?? '' });
  if (/^Invalid string: must match pattern/.test(message)) {
    return t('validation.pattern');
  }
  if (/^Invalid option: expected one of/.test(message)) {
    return t('validation.option');
  }
  if (/^Invalid input: expected .+/.test(message)) {
    return t('validation.type');
  }
  return message;
}

function issueLine(path: PropertyKey[], message: string): string {
  const label = path.length === 0 ? 'file' : path.map(String).join('.');
  return t('validation.issueLine', { path: label, message: humanizeMessage(message) });
}

export function validateScene(input: unknown): ValidationResult {
  const parsed = sceneSchema.safeParse(input);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 12).map((i) => issueLine(i.path, i.message));
    if (parsed.error.issues.length > 12) {
      issues.push(t('validation.moreIssues', { count: parsed.error.issues.length - 12 }));
    }
    return { ok: false, issues };
  }
  const data = parsed.data;
  const issues: string[] = [];
  const orderSet = new Set(data.order);

  if (orderSet.size !== data.order.length) {
    issues.push(t('validation.duplicateOrder'));
  }
  for (const id of data.order) {
    if (!data.elements[id]) issues.push(t('validation.missingElement', { id }));
  }
  if (Object.keys(data.elements).length !== data.order.length) {
    issues.push(t('validation.orderMismatch'));
  }

  let totalPoints = 0;
  for (const [id, el] of Object.entries(data.elements)) {
    if ('points' in el) totalPoints += el.points.length;
    if ((el as { id?: string }).id !== id) {
      issues.push(t('validation.idMismatch', { id }));
      continue;
    }
    if ('startBinding' in el && el.startBinding && !data.elements[el.startBinding.elementId]) {
      issues.push(t('validation.startBinding', { id }));
    }
    if ('endBinding' in el && el.endBinding && !data.elements[el.endBinding.elementId]) {
      issues.push(t('validation.endBinding', { id }));
    }
  }
  if (totalPoints > MAX_TOTAL_POINTS) {
    issues.push(t('validation.tooManyPoints', { count: totalPoints, max: MAX_TOTAL_POINTS }));
  }
  if (issues.length > 0) return { ok: false, issues };

  const now = new Date().toISOString();
  const elements = data.elements as Record<string, Element>;
  const order = data.order.filter((id) => elements[id]);
  for (const id of order) {
    const el = elements[id]!;
    if (el.type === 'text') {
      const box = textBox(el);
      el.w = Math.max(el.w, box.w);
      el.h = Math.max(el.h, box.h);
    }
    if (el.type === 'formula' && (!el.w || !el.h)) {
      // Preserve user resizing across save/import. Only repair an empty frame.
      Object.assign(el, formulaSize(el.source, el.fontSize));
    }
    if ((el.type === 'arrow' || el.type === 'line') && el.points.length !== 2) {
      el.points = [el.points[0]!, el.points[el.points.length - 1]!];
    }
  }

  const doc: SceneDoc = {
    schemaVersion: SCHEMA_VERSION,
    id: createId('scene'),
    name: sanitizeName(data.name) || t('validation.importedBoard'),
    createdAt: now,
    updatedAt: now,
    isSample: false,
    elements,
    order,
    appState: {
      viewport: data.appState?.viewport ?? { x: 0, y: 0, zoom: 1 },
      grid: data.appState?.grid ?? true,
      snap: data.appState?.snap ?? true,
    },
  };
  return { ok: true, doc };
}

/** Validates a board arriving from a sync peer, keeping its id and timestamps. */
export function validateSyncScene(input: unknown): SceneDoc | null {
  const parsed = sceneSchema.safeParse(input);
  if (!parsed.success) return null;
  const data = parsed.data;
  if (Object.keys(data.elements).length !== data.order.length) return null;
  const seen = new Set<string>();
  let totalPoints = 0;
  for (const id of data.order) {
    if (seen.has(id)) return null;
    seen.add(id);
    const el = data.elements[id];
    if (!el || el.id !== id) return null;
    if ('points' in el) totalPoints += el.points.length;
    if ('startBinding' in el && el.startBinding && !data.elements[el.startBinding.elementId]) {
      return null;
    }
    if ('endBinding' in el && el.endBinding && !data.elements[el.endBinding.elementId]) {
      return null;
    }
  }
  if (totalPoints > MAX_TOTAL_POINTS) return null;
  return {
    schemaVersion: SCHEMA_VERSION,
    id: data.id,
    name: sanitizeName(data.name) || t('validation.importedBoard'),
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
    isSample: false,
    elements: data.elements as Record<string, Element>,
    order: [...data.order],
    appState: data.appState ?? { viewport: { x: 0, y: 0, zoom: 1 }, grid: true, snap: true },
  };
}

export interface ParsedImport {
  scenes: SceneDoc[];
  warnings: string[];
  source: 'drawizz' | 'excalidraw';
  fit: boolean;
}

export interface ImportParseOptions {
  fileName?: string;
  theme?: 'dark' | 'light';
}

export type ImportParseResult =
  { ok: true; result: ParsedImport } | { ok: false; issues: string[] };

export function parseImportJson(text: string, options: ImportParseOptions = {}): ImportParseResult {
  if (text.length > LIMITS.maxImportBytes) {
    return {
      ok: false,
      issues: [
        t('validation.fileTooLarge', { mb: Math.round(LIMITS.maxImportBytes / 1024 / 1024) }),
      ],
    };
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, issues: [t('validation.invalidJson')] };
  }

  if (looksLikeExcalidraw(json)) {
    const base = options.fileName
      ? options.fileName
          .replace(/\.(excalidraw|json)$/i, '')
          .replace(/[_-]+/g, ' ')
          .trim()
      : '';
    const name = sanitizeName(base) || t('validation.importedBoard');
    const conversion = convertExcalidraw(json, name, options.theme ?? 'dark');
    if (!conversion.ok) return { ok: false, issues: conversion.issues };
    return {
      ok: true,
      result: {
        scenes: [conversion.doc],
        warnings: conversion.warnings,
        source: 'excalidraw',
        fit: true,
      },
    };
  }

  if (
    json &&
    typeof json === 'object' &&
    ((json as { kind?: string }).kind === 'drawizz.bundle' ||
      (json as { kind?: string }).kind === 'draviz.bundle') &&
    Array.isArray((json as { scenes?: unknown }).scenes)
  ) {
    const scenes = (json as { scenes: unknown[] }).scenes;
    if (scenes.length === 0) return { ok: false, issues: [t('validation.bundleEmpty')] };
    if (scenes.length > 200) return { ok: false, issues: [t('validation.bundleTooMany')] };
    const out: SceneDoc[] = [];
    const allIssues: string[] = [];
    scenes.forEach((scene, index) => {
      const result = validateScene(scene);
      if (result.ok) out.push(result.doc);
      else
        allIssues.push(
          ...result.issues.map((i) => t('validation.boardPrefix', { index: index + 1, issue: i })),
        );
    });
    if (allIssues.length > 0) return { ok: false, issues: allIssues.slice(0, 12) };
    return { ok: true, result: { scenes: out, warnings: [], source: 'drawizz', fit: false } };
  }

  const single = validateScene(json);
  if (!single.ok) return { ok: false, issues: single.issues };
  return {
    ok: true,
    result: { scenes: [single.doc], warnings: [], source: 'drawizz', fit: false },
  };
}
