/**
 * Handwriting recognition through a vision model.
 *
 * The on-device template matcher is honest but limited: it reads a tidy printed hand and
 * loses to real writing. A vision model does not have that ceiling, so the drawing can be
 * sent to one instead — the user's own Gemini/OpenAI key, chosen by them, held only in this app session
 * (never deliberately persisted), and never used unless handwriting recognition is actually requested.
 *
 * Two rules that matter:
 * - No silent fallback that pretends. If the model call fails the caller is told why, so
 *   the user can see "the key is wrong" instead of a quietly worse reading.
 * - The image is the drawing and nothing else. No board content, no board name, no text.
 */
import type { DrawnStroke } from './handwriting';

export type AiProvider = 'gemini' | 'openai' | 'compatible';

export interface AiInkConfig {
  provider: AiProvider;
  apiKey: string;
  model: string;
  /** Only for `compatible`: an OpenAI-shaped endpoint. */
  baseUrl: string;
}

const STORAGE_KEY = 'drawizz.aiInk.v1';

/** Sensible starting point per provider, so the dialog is usable without reading docs. */
export const AI_PRESETS: Record<AiProvider, { model: string; baseUrl: string; label: string }> = {
  gemini: {
    model: 'gemini-2.5-flash',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    label: 'Google Gemini',
  },
  openai: {
    model: 'gpt-4o-mini',
    baseUrl: 'https://api.openai.com/v1',
    label: 'OpenAI',
  },
  compatible: {
    model: '',
    baseUrl: '',
    label: 'OpenAI-uyumlu sunucu',
  },
};

export const DEFAULT_AI_CONFIG: AiInkConfig = {
  provider: 'gemini',
  apiKey: '',
  model: AI_PRESETS.gemini.model,
  baseUrl: AI_PRESETS.gemini.baseUrl,
};

// Provider preferences survive reloads, but the API credential lives only in memory.
let sessionConfig: AiInkConfig = { ...DEFAULT_AI_CONFIG };

function storePreferences({ provider, model, baseUrl }: AiInkConfig): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ provider, model, baseUrl }));
  } catch {
    // If replacing a legacy entry fails, at least try to remove the old credential.
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* Storage is unavailable. */ }
  }
}

/** Read preferences. Migrate any old plaintext key into this session only, then erase it. */
export function aiConfig(): AiInkConfig {
  if (typeof localStorage === 'undefined') return { ...sessionConfig };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...sessionConfig };
    const parsed = JSON.parse(raw) as Partial<AiInkConfig> | null;
    const provider =
      parsed?.provider === 'openai' || parsed?.provider === 'compatible' || parsed?.provider === 'gemini'
        ? parsed.provider
        : 'gemini';
    const preset = AI_PRESETS[provider];
    const baseUrl = typeof parsed?.baseUrl === 'string' && parsed.baseUrl.trim() ? parsed.baseUrl : preset.baseUrl;
    const legacyKey = typeof parsed?.apiKey === 'string' ? parsed.apiKey : null;
    const sameEndpoint = provider === sessionConfig.provider && baseUrl === sessionConfig.baseUrl;
    sessionConfig = {
      provider,
      apiKey: legacyKey ?? (sameEndpoint ? sessionConfig.apiKey : ''),
      model: typeof parsed?.model === 'string' && parsed.model.trim() ? parsed.model : preset.model,
      baseUrl,
    };
    if (parsed && Object.prototype.hasOwnProperty.call(parsed, 'apiKey')) storePreferences(sessionConfig);
  } catch {
    // Bad preferences must not expose their contents or crash the app.
    sessionConfig = { ...DEFAULT_AI_CONFIG };
  }
  return { ...sessionConfig };
}

// Migrate on application startup, not only after someone opens the settings dialog.
aiConfig();

export function saveAiConfig(config: AiInkConfig): void {
  sessionConfig = { ...config };
  storePreferences(sessionConfig);
}

export function aiConfigured(config: AiInkConfig = aiConfig()): boolean {
  if (!config.apiKey.trim()) return false;
  if (!config.model.trim()) return false;
  if (config.provider === 'compatible' && !config.baseUrl.trim()) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Drawing the ink into an image
// ---------------------------------------------------------------------------

/**
 * Renders the strokes into a PNG data URL.
 *
 * A white background and dark ink are deliberate: a vision model reading a dark transparent
 * image on a dark theme can lose the strokes entirely, and the drawing is what it must see.
 */
export function inkToPngDataUrl(strokes: DrawnStroke[], size = 512): string | null {
  if (typeof document === 'undefined') return null;
  if (strokes.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const stroke of strokes) {
    for (const point of stroke.points) {
      if (point.x < minX) minX = point.x;
      if (point.y < minY) minY = point.y;
      if (point.x > maxX) maxX = point.x;
      if (point.y > maxY) maxY = point.y;
    }
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;

  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  const padding = Math.max(width, height) * 0.12 + 8;
  const span = Math.max(width, height) + padding * 2;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  // Uniform scaling keeps the symbol's proportions: a squashed drawing is a different
  // symbol, which is the mistake this project already paid for once.
  const scale = size / span;
  const offsetX = (span - width) / 2 - minX;
  const offsetY = (span - height) / 2 - minY;

  ctx.strokeStyle = '#111111';
  ctx.lineWidth = Math.max(2, size * 0.008);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const stroke of strokes) {
    if (stroke.points.length === 0) continue;
    ctx.beginPath();
    stroke.points.forEach((point, index) => {
      const x = (point.x + offsetX) * scale;
      const y = (point.y + offsetY) * scale;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  try {
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// The request
// ---------------------------------------------------------------------------

const PROMPT = [
  'This image shows a handwritten mathematical expression on white paper.',
  'Transcribe it into LaTeX.',
  'Rules:',
  '- Reply with the LaTeX only, on one line. No explanation, no code fences, no $ signs.',
  '- Use standard LaTeX commands: \\frac{}{}, \\sqrt{}, \\int_{}^{}, \\sum_{}^{}, ^{}, _{}.',
  '- If the handwriting is ambiguous, choose the most likely mathematics reading.',
  '- If the image contains no readable mathematics, reply exactly: UNREADABLE',
].join('\n');

/** Pulls a LaTeX-ish answer out of whatever wrapper the model added around it. */
export function cleanModelLatex(raw: string): string {
  let text = raw.trim();
  // Code fences, the usual decoration even when asked not to.
  text = text.replace(/^```(?:latex|tex|math)?\s*/i, '').replace(/```\s*$/, '');
  text = text.trim();
  // Display-maths delimiters.
  text = text.replace(/^\$\$?/, '').replace(/\$\$?$/, '');
  text = text.replace(/^\\\[/, '').replace(/\\\]$/, '');
  text = text.trim();
  // A single line: a formula is one expression, and multi-line answers are chatter.
  const firstLine = text.split('\n').map((line) => line.trim()).find((line) => line.length > 0);
  return (firstLine ?? '').trim();
}

export class AiInkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiInkError';
  }
}

/**
 * Turns anything thrown into a sentence a person can act on.
 *
 * `(undefined)` on screen is worse than useless: the Tauri HTTP client rejects with a
 * plain string or a permission object, not an Error, so reading `.message` dropped the one
 * fact worth having. Whatever the shape, something readable comes out.
 */
export function describeFetchFailure(error: unknown): string {
  if (error instanceof AiInkError) return error.message;
  if (typeof error === 'string' && error.trim()) return error;
  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>;
    for (const key of ['message', 'error', 'reason', 'detail']) {
      const value = record[key];
      if (typeof value === 'string' && value.trim()) return value;
      if (value && typeof value === 'object') {
        const nested = (value as Record<string, unknown>).message;
        if (typeof nested === 'string' && nested.trim()) return nested;
      }
    }
    try {
      const json = JSON.stringify(error);
      if (json && json !== '{}') return json.slice(0, 300);
    } catch {
      /* Fall through. */
    }
  }
  return 'bilinmeyen hata';
}

/** True for an aborted/timed-out request, whichever transport produced it. */
function isTimeout(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const record = error as Record<string, unknown>;
  const name = typeof record.name === 'string' ? record.name : '';
  const message = typeof record.message === 'string' ? record.message : '';
  return /abort/i.test(name) || /abort|timed? ?out/i.test(message);
}

/** Host of a base URL, for a message that says which server was actually called. */
export function endpointHost(baseUrl: string): string {
  try {
    return new URL(baseUrl.includes('://') ? baseUrl : 'https://' + baseUrl).host;
  } catch {
    return '';
  }
}

function secureBaseUrl(config: AiInkConfig): string {
  let url: URL;
  try {
    url = new URL(config.baseUrl);
  } catch {
    throw new AiInkError('Geçerli bir sunucu adresi gir.');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) ||
      url.username || url.password || url.search || url.hash) {
    throw new AiInkError('API anahtarları için HTTPS veya yerel loopback adresi kullan.');
  }
  return url.href.replace(/\/$/, '');
}

// Both browser and native fetch must not forward a credential to a redirect destination.
const noRedirects = { redirect: 'error' as const, maxRedirections: 0 };


function dataUrlToBase64(dataUrl: string): { mimeType: string; data: string } {
  const match = /^data:([^;]+);base64,(.*)$/.exec(dataUrl);
  if (!match) throw new AiInkError('Çizim görüntüsü oluşturulamadı.');
  return { mimeType: match[1]!, data: match[2]! };
}

/** Longest a model call may take before it is reported as unresponsive. */
const RECOGNIZE_TIMEOUT_MS = 60_000;
/** The model list should be quick; a slow one is a broken server, not a slow drawing. */
const LIST_TIMEOUT_MS = 20_000;

/**
 * Uses the Tauri HTTP plugin when present (no CORS), otherwise the plain fetch.
 *
 * Every request carries a timeout: an unresponsive endpoint would otherwise leave the
 * dialog spinning with no way to tell a hung server from a slow one.
 */
async function postJson(url: string, body: unknown, headers: Record<string, string>): Promise<unknown> {
  let fetchImpl: typeof fetch = fetch;
  // The plugin bypasses the webview's CORS rules, which block direct calls to some
  // providers. Only inside Tauri: the module imports elsewhere, but its transport needs
  // the host bridge, and calling it outside one fails with an unhelpful IPC error.
  const inTauri =
    typeof window !== 'undefined' &&
    typeof (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ !== 'undefined';
  if (inTauri) {
    try {
      const mod = (await import('@tauri-apps/plugin-http')) as { fetch?: typeof fetch };
      if (mod.fetch) fetchImpl = mod.fetch;
    } catch {
      /* Fall back to the global fetch. */
    }
  }

  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      ...noRedirects,
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(RECOGNIZE_TIMEOUT_MS),
    });
  } catch (error) {
    if (isTimeout(error)) {
      throw new AiInkError(
        `Sunucu ${RECOGNIZE_TIMEOUT_MS / 1000} saniyede cevap vermedi (${endpointHost(url)}). Sunucu yoğun olabilir; tekrar dene.`,
      );
    }
    throw new AiInkError(
      `Sunucuya ulaşılamadı (${endpointHost(url)}). İnternet bağlantısını ve sunucu adresini kontrol et.`,
    );
  }

  let text: string;
  try { text = await response.text(); }
  catch { throw new AiInkError('Sunucunun yanıtı okunamadı.'); }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new AiInkError(`Anahtar reddedildi (${response.status}). Anahtarı kontrol et.`);
    }
    if (response.status === 429) {
      throw new AiInkError(`Kota doldu (429). Biraz bekle ya da başka model seç.`);
    }
    throw new AiInkError(`Sunucu hatası (${response.status}).`);
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new AiInkError('Sunucudan okunamayan bir yanıt geldi.');
  }
}

/**
 * Sends the drawing to the configured vision model and returns its LaTeX.
 *
 * Throws {@link AiInkError} with a message meant for the user: a failed call is never
 * turned into a silent, worse reading.
 */
export async function recognizeInkWithAi(
  strokes: DrawnStroke[],
  config: AiInkConfig = aiConfig(),
  /** Overridable so a platform without a canvas, and the tests, can supply the image. */
  render: (ink: DrawnStroke[]) => string | null = inkToPngDataUrl,
): Promise<{ latex: string; model: string }> {
  if (!aiConfigured(config)) {
    throw new AiInkError('Önce Ayarlar’dan bir model anahtarı gir.');
  }
  const dataUrl = render(strokes);
  if (!dataUrl) throw new AiInkError('Çizim görüntüye çevrilemedi.');
  const { mimeType, data } = dataUrlToBase64(dataUrl);

  let raw = '';
  let finish = '';

  if (config.provider === 'gemini') {
    const base = secureBaseUrl(config);
    const url = `${base}/models/${encodeURIComponent(config.model)}:generateContent`;
    const payload = {
      contents: [
        {
          parts: [{ text: PROMPT }, { inline_data: { mime_type: mimeType, data } }],
        },
      ],
      generationConfig: {
        temperature: 0,
        // Thinking models spend this budget on reasoning before writing anything, so a
        // small number can produce an empty answer. Leave real room and switch the
        // reasoning off where the model allows it: transcription needs no deliberation.
        maxOutputTokens: 4096,
        thinkingConfig: { thinkingBudget: 0 },
      },
    };
    const json = (await postJson(url, payload, { 'x-goog-api-key': config.apiKey })) as {
      candidates?: {
        content?: { parts?: { text?: string }[] };
        finishReason?: string;
      }[];
      promptFeedback?: { blockReason?: string };
    };
    finish = json.candidates?.[0]?.finishReason ?? json.promptFeedback?.blockReason ?? '';
    raw = (json.candidates?.[0]?.content?.parts ?? [])
      .map((part) => part.text ?? '')
      .join('')
      .trim();
  } else {
    const base = secureBaseUrl(config);
    const url = `${base}/chat/completions`;
    const payload = {
      model: config.model,
      temperature: 0,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: PROMPT },
            { type: 'image_url', image_url: { url: `data:${mimeType};base64,${data}` } },
          ],
        },
      ],
    };
    const json = (await postJson(url, payload, {
      authorization: `Bearer ${config.apiKey}`,
    })) as {
      choices?: {
        message?: { content?: string | { type?: string; text?: string }[]; reasoning_content?: string };
        finish_reason?: string;
      }[];
    };
    const choice = json.choices?.[0];
    finish = choice?.finish_reason ?? '';
    // A vision-capable server may answer with content parts instead of one string, and a
    // reasoning model may put its words in a different field entirely. Reading only the
    // string field reported "empty answer" while a real answer sat right there.
    const content = choice?.message?.content;
    if (typeof content === 'string') raw = content.trim();
    else if (Array.isArray(content)) {
      raw = content
        .map((part) => (typeof part === 'string' ? part : part?.text ?? ''))
        .join('')
        .trim();
    }
    if (!raw) raw = choice?.message?.reasoning_content?.trim() ?? '';
  }

  if (!raw) {
    // Say *why* it was empty: a token or content-filter stop is a different problem from a
    // model that simply had nothing to say, and the user can only act on the real reason.
    if (/length|max_tokens|max_output/i.test(finish)) {
      throw new AiInkError('Model cevabı token sınırına takıldı. Daha kısa bir çizim dene ya da başka model seç.');
    }
    if (/safety|block|content_filter/i.test(finish)) {
      throw new AiInkError('Model bu çizimi güvenlik filtresi yüzünden reddetti.');
    }
    throw new AiInkError('Model boş yanıt döndü. Model görüntü okuyabiliyor mu?');
  }

  const latex = cleanModelLatex(raw);
  if (!latex) throw new AiInkError('Modelden formül çıkarılamadı.');
  if (/^UNREADABLE/i.test(latex)) {
    throw new AiInkError('Model bu çizimde okunabilir bir formül görmedi.');
  }
  return { latex, model: config.model };
}

// ---------------------------------------------------------------------------
// Discovering the models a key can actually use
// ---------------------------------------------------------------------------

/** A model the provider says this key may call. */
export interface AvailableModel {
  id: string;
  /**
   * Whether it can read an image: stated by the provider, guessed from the name, or unknown.
   *
   * A custom server usually declares nothing. Calling those "not vision" was wrong and hid
   * the very models the user was configuring — so unknown stays unknown and is offered,
   * with the connection test as the honest way to find out.
   */
  vision: 'yes' | 'no' | 'unknown';
}

/**
 * Prefers models that can read an image.
 *
 * The point of this list is handwriting, so a text-only model is useless here. The order is
 * deliberate: the everyday vision models first, then the unknown ones, then everything else,
 * so the obvious default sits at the top of the picker.
 */
function modelRank(id: string): number {
  const name = id.toLowerCase();
  const vision = /vision|4o|omni|gemini|claude-3|claude-4|gpt-4\.1|gpt-5|llava|qwen.*vl|pixtral/;
  if (!vision.test(name)) return 90;
  if (name.includes('flash') || name.includes('mini') || name.includes('haiku')) return 10;
  if (name.includes('pro') || name.includes('sonnet')) return 20;
  return 30;
}

function looksVisionCapable(id: string, declared?: string[]): 'yes' | 'no' | 'unknown' {
  if (declared && declared.length > 0) {
    // The provider stated its input kinds: this is fact, not a guess.
    return declared.some((kind) => /image|vision|multimodal/i.test(kind)) ? 'yes' : 'no';
  }
  return /vision|4o|omni|gemini|claude-3|claude-4|gpt-4\.1|gpt-5|llava|qwen.*vl|pixtral/i.test(id)
    ? 'yes'
    : 'unknown';
}

/**
 * Asks the provider which models this key can use.
 *
 * Typing a model name from memory is where most setups fail: the name changes, the tier does
 * not include it, or it is text-only. Reading the list from the provider removes the guess.
 */
export async function listModels(
  config: AiInkConfig = aiConfig(),
): Promise<AvailableModel[]> {
  if (!config.apiKey.trim()) throw new AiInkError('Önce bir API anahtarı gir.');
  if (config.provider === 'compatible' && !config.baseUrl.trim()) {
    throw new AiInkError('Önce sunucu adresini gir.');
  }

  const base = secureBaseUrl(config);
  const url =
    config.provider === 'gemini'
      ? `${base}/models?pageSize=200`
      : `${base}/models`;
  const headers: Record<string, string> = {};
  if (config.provider === 'gemini') headers['x-goog-api-key'] = config.apiKey;
  else headers.authorization = `Bearer ${config.apiKey}`;

  const json = await getJson(url, headers);
  const out: AvailableModel[] = [];

  if (config.provider === 'gemini') {
    const parsed = json as { models?: { name?: string; supportedGenerationMethods?: string[]; inputTokenLimit?: number }[] };
    for (const model of parsed.models ?? []) {
      const raw = model.name ?? '';
      const id = raw.replace(/^models\//, '');
      if (!id) continue;
      // Only models that can generate: an embedding model cannot read a drawing.
      const methods = model.supportedGenerationMethods ?? [];
      if (methods.length > 0 && !methods.includes('generateContent')) continue;
      out.push({ id, vision: looksVisionCapable(id) });
    }
  } else {
    const parsed = json as { data?: { id?: string; architecture?: { input_modalities?: string[] } }[] };
    for (const model of parsed.data ?? []) {
      const id = model.id ?? '';
      if (!id) continue;
      out.push({ id, vision: looksVisionCapable(id, model.architecture?.input_modalities) });
    }
  }

  const order = { yes: 0, unknown: 1, no: 2 } as const;
  return out.sort((a, b) => {
    if (a.vision !== b.vision) return order[a.vision] - order[b.vision];
    return modelRank(a.id) - modelRank(b.id) || a.id.localeCompare(b.id);
  });
}

/** Shared GET used by the model list. */
async function getJson(url: string, headers: Record<string, string>): Promise<unknown> {
  let fetchImpl: typeof fetch = fetch;
  const inTauri =
    typeof window !== 'undefined' &&
    typeof (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ !== 'undefined';
  if (inTauri) {
    try {
      const mod = (await import('@tauri-apps/plugin-http')) as { fetch?: typeof fetch };
      if (mod.fetch) fetchImpl = mod.fetch;
    } catch {
      /* Fall back to the global fetch. */
    }
  }

  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      ...noRedirects,
      headers,
      signal: AbortSignal.timeout(LIST_TIMEOUT_MS),
    });
  } catch (error) {
    if (isTimeout(error)) {
      throw new AiInkError(
        `Model listesi ${LIST_TIMEOUT_MS / 1000} saniyede gelmedi (${endpointHost(url)}).`,
      );
    }
    throw new AiInkError(
      `Model listesi alınamadı (${endpointHost(url)}).`,
    );
  }

  let text: string;
  try { text = await response.text(); }
  catch { throw new AiInkError('Sunucunun yanıtı okunamadı.'); }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new AiInkError(`Anahtar reddedildi (${response.status}).`);
    }
    throw new AiInkError(`Model listesi alınamadı (${response.status}).`);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new AiInkError('Model listesi okunamadı.');
  }
}
