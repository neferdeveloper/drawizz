/**
 * Personal handwriting rules: the app learns how *you* build a symbol, not the drawing.
 *
 * A hand never repeats a shape exactly, so storing the ink would only ever match the one
 * attempt it came from. What repeats is the construction: how many strokes, whether the
 * line closes, how much of it is horizontal, how the ink is distributed. One correction
 * therefore teaches a rule that survives the next attempt — that is the "algorithm
 * remembers" behaviour, and it stays small enough to keep on the device.
 *
 * Only measurements and the symbol are stored: no board content, no text, nothing that
 * leaves the machine.
 */
import type { DrawnStroke, LearnedRule, ShapeFeatures } from './handwriting';
import { FEATURE_KEYS, FEATURE_TOLERANCE, shapeFeatures } from './handwriting';

export interface LearnedEntry extends LearnedRule {
  updated: number;
}

const STORAGE_KEY = 'drawizz.learnedRules.v1';
const MAX_ENTRIES = 120;
/** A rule describes one symbol; a whole formula would be useless as a rule. */
const MAX_LATEX = 8;

function canStore(): boolean {
  return typeof localStorage !== 'undefined';
}

function zeroFeatures(): ShapeFeatures {
  const out = {} as ShapeFeatures;
  for (const key of FEATURE_KEYS) out[key] = 0;
  return out;
}

function coerceFeatures(value: unknown): ShapeFeatures | null {
  if (!value || typeof value !== 'object') return null;
  const source = value as Record<string, unknown>;
  const out = zeroFeatures();
  for (const key of FEATURE_KEYS) {
    const n = source[key];
    if (typeof n !== 'number' || !Number.isFinite(n)) return null;
    out[key] = n;
  }
  return out;
}

/** Reads the store defensively: a corrupted or older entry drops out instead of throwing. */
export function learnedEntries(): LearnedEntry[] {
  if (!canStore()) return [];
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return [];
  }
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: LearnedEntry[] = [];
    for (const item of parsed) {
      const entry = item as Partial<LearnedEntry> | null;
      if (!entry || typeof entry.latex !== 'string' || !entry.latex.trim()) continue;
      const features = coerceFeatures(entry.features);
      if (!features) continue;
      const spread = coerceFeatures(entry.spread) ?? zeroFeatures();
      out.push({
        latex: entry.latex,
        features,
        spread,
        hits: Number.isFinite(entry.hits) ? Math.max(1, Math.floor(entry.hits as number)) : 1,
        updated: Number.isFinite(entry.updated) ? (entry.updated as number) : 0,
      });
    }
    return out;
  } catch {
    return [];
  }
}

function write(entries: LearnedEntry[]) {
  if (!canStore()) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    /* A full quota must not break formula editing. */
  }
}

/** Learned rules in the shape the recogniser consumes. */
export function learnedRules(): LearnedRule[] {
  return learnedEntries().map((entry) => ({
    latex: entry.latex,
    features: entry.features,
    spread: entry.spread,
    hits: entry.hits,
  }));
}

export function learnedCount(): number {
  return learnedEntries().length;
}

/** Tiny shapes are noise, not a writing sample. */
function isLearnable(latex: string, strokes: DrawnStroke[]): boolean {
  const clean = latex.trim();
  if (!clean || clean.length > MAX_LATEX) return false;
  // One symbol only: no spaces, no structure, no prose.
  if (/\s/.test(clean)) return false;
  if (/\\frac|\\sqrt|\\sum|\\prod/.test(clean)) return false;
  const points = strokes.reduce((total, stroke) => total + stroke.points.length, 0);
  return points >= 4;
}

/**
 * Folds a new sample into an existing rule: running mean, and a spread that only grows
 * when this hand's own attempts actually disagree more than the built-in tolerance.
 */
function mergeSample(entry: LearnedEntry, sample: ShapeFeatures): LearnedEntry {
  const n = entry.hits + 1;
  const features = zeroFeatures();
  const spread = zeroFeatures();
  for (const key of FEATURE_KEYS) {
    const oldMean = entry.features[key];
    const mean = oldMean + (sample[key] - oldMean) / n;
    features[key] = mean;
    // Deviations from the mean, accumulated the same way, then turned into a spread.
    const oldM2 = Math.pow(entry.spread[key] * Math.max(1, entry.hits - 1), 2);
    const m2 = oldM2 + (sample[key] - oldMean) * (sample[key] - mean);
    const std = n > 1 ? Math.sqrt(Math.max(0, m2) / (n - 1)) : 0;
    // Twice the spread covers this hand's normal variation; never below the built-in floor.
    spread[key] = Math.min(
      Math.max(std * 2, 0),
      FEATURE_TOLERANCE[key] * 1.4,
    );
  }
  return { latex: entry.latex, features, spread, hits: n, updated: Date.now() };
}

/**
 * Records "for this hand, this symbol looks like *this*".
 *
 * Returns the number of learned rules, or null when the correction was not learnable.
 * The same symbol replaces its rule instead of piling up near-duplicates: the newest
 * measurements give the best picture of the hand.
 */
export function rememberSymbol(strokes: DrawnStroke[], latex: string): number | null {
  if (!canStore() || !isLearnable(latex, strokes)) return null;
  const sample = shapeFeatures(strokes);
  const symbol = latex.trim();
  const entries = learnedEntries();
  const existing = entries.find((entry) => entry.latex === symbol);
  if (existing) {
    const merged = mergeSample(existing, sample);
    const index = entries.indexOf(existing);
    entries[index] = merged;
  } else {
    entries.push({ latex: symbol, features: sample, spread: zeroFeatures(), hits: 1, updated: Date.now() });
  }
  // Keep the most confirmed rules when trimming: a one-off experiment should be the first
  // thing to go, not a symbol this hand writes every day.
  if (entries.length > MAX_ENTRIES) {
    entries.sort((a, b) => b.hits - a.hits || b.updated - a.updated);
    entries.length = MAX_ENTRIES;
  }
  write(entries);
  return entries.length;
}

/** Clears every learned rule. Returns how many were removed. */
export function forgetRules(): number {
  const count = learnedEntries().length;
  write([]);
  return count;
}

/** Forgets one symbol, for correcting a bad lesson. */
export function forgetRule(latex: string): number {
  const entries = learnedEntries().filter((entry) => entry.latex !== latex.trim());
  write(entries);
  return entries.length;
}

/** A short human description of a learned rule, so the user can see what was learned. */
export function describeRule(entry: LearnedEntry): string {
  const parts: string[] = [];
  if (entry.features.closed > 0.5) parts.push('kapalı');
  if (entry.features.strokes > 1.5) parts.push(`${Math.round(entry.features.strokes)} hamle`);
  if (entry.features.hor > 0.5) parts.push('yatay');
  else if (entry.features.ver > 0.5) parts.push('dikey');
  return parts.length > 0 ? parts.join(', ') : 'tek çizgi';
}
