import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AI_PRESETS,
  aiConfig,
  aiConfigured,
  AiInkError,
  cleanModelLatex,
  describeFetchFailure,
  endpointHost,
  listModels,
  recognizeInkWithAi,
  saveAiConfig,
} from '../domain/aiInk';
import type { DrawnStroke } from '../domain/handwriting';

const strokes: DrawnStroke[] = [
  { points: [{ x: 10, y: 10 }, { x: 10, y: 40 }] },
  { points: [{ x: 20, y: 60 }, { x: 60, y: 62 }] },
];

/** jsdom has no canvas 2D context, so the PNG step is supplied directly. */
const fakePng = () => 'data:image/png;base64,AAAA';

function okJson(body: unknown) {
  return {
    ok: true,
    status: 200,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

describe('AI settings', () => {
  beforeEach(() => {
    localStorage.clear();
    saveAiConfig({ provider: 'gemini', apiKey: '', model: AI_PRESETS.gemini.model, baseUrl: AI_PRESETS.gemini.baseUrl });
  });

  it('starts unconfigured without a key', () => {
    expect(aiConfigured(aiConfig())).toBe(false);
  });

  it('keeps the current key in memory without persisting it', () => {
    saveAiConfig({
      provider: 'gemini',
      apiKey: 'test-key',
      model: 'gemini-2.5-flash',
      baseUrl: AI_PRESETS.gemini.baseUrl,
    });
    const loaded = aiConfig();
    expect(loaded.apiKey).toBe('test-key');
    expect(localStorage.getItem('drawizz.aiInk.v1')).not.toContain('test-key');
    expect(JSON.parse(localStorage.getItem('drawizz.aiInk.v1')!)).not.toHaveProperty('apiKey');
    expect(aiConfigured(loaded)).toBe(true);
  });

  it('migrates a legacy plaintext key and erases it from persistent preferences', () => {
    localStorage.setItem('drawizz.aiInk.v1', JSON.stringify({
      provider: 'gemini', apiKey: 'old-secret', model: 'gemini-2.5-flash',
      baseUrl: AI_PRESETS.gemini.baseUrl,
    }));
    expect(aiConfig().apiKey).toBe('old-secret');
    expect(localStorage.getItem('drawizz.aiInk.v1')).not.toContain('old-secret');
    saveAiConfig({ ...aiConfig(), apiKey: '' });
    expect(aiConfig().apiKey).toBe('');
  });

  it('reloads preferences but not the session key', async () => {
    saveAiConfig({ ...aiConfig(), apiKey: 'session-only' });
    vi.resetModules();
    const reloaded = await import('../domain/aiInk');
    expect(reloaded.aiConfig().apiKey).toBe('');
    expect(reloaded.aiConfig().model).toBe(aiConfig().model);
  });

  it('falls back to defaults when storage holds junk', () => {
    localStorage.setItem('drawizz.aiInk.v1', '{not json');
    expect(aiConfig().provider).toBe('gemini');
  });

  it('requires a server address for a compatible endpoint', () => {
    expect(
      aiConfigured({ provider: 'compatible', apiKey: 'k', model: 'm', baseUrl: '' }),
    ).toBe(false);
    expect(
      aiConfigured({ provider: 'compatible', apiKey: 'k', model: 'm', baseUrl: 'http://x/v1' }),
    ).toBe(true);
  });
});

describe('model answer cleaning', () => {
  it('strips code fences and dollar delimiters', () => {
    expect(cleanModelLatex('```latex\n\\frac{1}{2}\n```')).toBe('\\frac{1}{2}');
    expect(cleanModelLatex('$$\\int_0^1 x\\,dx$$')).toBe('\\int_0^1 x\\,dx');
    expect(cleanModelLatex('\\[ a + b \\]')).toBe('a + b');
  });

  it('keeps only the formula line when the model explains itself', () => {
    expect(cleanModelLatex('Here it is:\n\\sqrt{x}\nHope that helps')).toBe('Here it is:');
  });

  it('handles an empty answer', () => {
    expect(cleanModelLatex('   ')).toBe('');
  });
});

describe('sending the drawing to a model', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('refuses to call anything without a key', async () => {
    await expect(
      recognizeInkWithAi(strokes, { provider: 'gemini', apiKey: '', model: 'm', baseUrl: 'https://x' }, fakePng),
    ).rejects.toBeInstanceOf(AiInkError);
  });

  it('posts the image to Gemini and returns its LaTeX', async () => {
    const fetchMock = vi.fn(async () => okJson({ candidates: [{ content: { parts: [{ text: '\\int_0^1 x' }] } }] }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await recognizeInkWithAi(strokes, {
      provider: 'gemini',
      apiKey: 'k',
      model: 'gemini-2.5-flash',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    }, fakePng);

    expect(result.latex).toBe('\\int_0^1 x');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('gemini-2.5-flash');
    expect(new URL(url).searchParams.has('key')).toBe(false);
    expect(init.headers).toMatchObject({ 'x-goog-api-key': 'k' });
    expect(init.redirect).toBe('error');
    const body = JSON.parse(String(init.body)) as { contents: { parts: unknown[] }[] };
    expect(body.contents[0]!.parts.length).toBe(2);
  });

  it('lists Gemini models using a credential header, never the URL', async () => {
    const fetchMock = vi.fn(async () => okJson({ models: [] }));
    vi.stubGlobal('fetch', fetchMock);
    await listModels({ provider: 'gemini', apiKey: 'fake-key', model: '', baseUrl: AI_PRESETS.gemini.baseUrl });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(new URL(url).searchParams.has('key')).toBe(false);
    expect(init.headers).toMatchObject({ 'x-goog-api-key': 'fake-key' });
    expect(init.redirect).toBe('error');
  });

  it('rejects non-loopback HTTP model endpoints before sending a key', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(listModels({ provider: 'compatible', apiKey: 'fake-key', model: '', baseUrl: 'http://example.test/v1' }))
      .rejects.toBeInstanceOf(AiInkError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses the OpenAI chat shape for an OpenAI-shaped provider', async () => {
    const fetchMock = vi.fn(async () => okJson({ choices: [{ message: { content: 'a+b' } }] }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await recognizeInkWithAi(strokes, {
      provider: 'openai',
      apiKey: 'sk-x',
      model: 'gpt-4o-mini',
      baseUrl: 'https://api.openai.com/v1',
    }, fakePng);

    expect(result.latex).toBe('a+b');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect(init.headers).toMatchObject({ authorization: 'Bearer sk-x' });
  });

  it('reports a rejected key with a message the user can act on', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 401,
        text: async () => JSON.stringify({ error: { message: 'API key not valid' } }),
      })) as unknown as typeof fetch,
    );

    await expect(
      recognizeInkWithAi(strokes, { provider: 'gemini', apiKey: 'bad', model: 'm', baseUrl: 'https://x' }, fakePng),
    ).rejects.toThrow(/Anahtar reddedildi/);
  });

  it('does not reveal a provider-echoed secret on errors', async () => {
    const secret = 'fake-private-key-12345';
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false, status: 401, text: async () => JSON.stringify({ error: { message: secret } }),
    })));
    for (const operation of [() => recognizeInkWithAi(strokes, { provider: 'gemini', apiKey: secret, model: 'm', baseUrl: 'https://x' }, fakePng),
      () => listModels({ provider: 'gemini', apiKey: secret, model: 'm', baseUrl: 'https://x' })]) {
      const error = await operation().catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(AiInkError);
      expect(String(error)).not.toContain(secret);
    }
  });

  it('explains an exhausted quota instead of failing silently', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 429, text: async () => 'quota' })) as unknown as typeof fetch,
    );

    await expect(
      recognizeInkWithAi(strokes, { provider: 'gemini', apiKey: 'k', model: 'm', baseUrl: 'https://x' }, fakePng),
    ).rejects.toThrow(/Kota doldu/);
  });

  it('says so when the model sees no formula', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => okJson({ candidates: [{ content: { parts: [{ text: 'UNREADABLE' }] } }] })) as unknown as typeof fetch,
    );

    await expect(
      recognizeInkWithAi(strokes, { provider: 'gemini', apiKey: 'k', model: 'm', baseUrl: 'https://x' }, fakePng),
    ).rejects.toThrow(/okunabilir bir formül görmedi/);
  });
});


describe('listing the models a key can use', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function getOk(body: unknown) {
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify(body),
    } as unknown as Response;
  }

  it('lists only Gemini models that can generate, image-capable first', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        getOk({
          models: [
            { name: 'models/embedding-001', supportedGenerationMethods: ['embedContent'] },
            { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
          ],
        }),
      ) as unknown as typeof fetch,
    );

    const models = await listModels({
      provider: 'gemini',
      apiKey: 'k',
      model: '',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    });

    const ids = models.map((item) => item.id);
    expect(ids).toContain('gemini-2.5-flash');
    expect(ids).toContain('gemini-2.5-pro');
    // An embedding model cannot read a drawing, so it must not be offered.
    expect(ids.some((id) => id.includes('embedding'))).toBe(false);
    expect(models[0]!.vision).toBe('yes');
  });

  it('lists OpenAI-shaped models and flags image input from the declared modalities', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        getOk({
          data: [
            { id: 'text-embedding-3-small', architecture: { input_modalities: ['text'] } },
            { id: 'gpt-4o', architecture: { input_modalities: ['text', 'image'] } },
          ],
        }),
      ) as unknown as typeof fetch,
    );

    const models = await listModels({
      provider: 'openai',
      apiKey: 'sk-x',
      model: '',
      baseUrl: 'https://api.openai.com/v1',
    });

    expect(models[0]!.id).toBe('gpt-4o');
    expect(models[0]!.vision).toBe('yes');
    expect(models.find((item) => item.id === 'text-embedding-3-small')!.vision).toBe('no');
  });

  it('refuses to list without a key', async () => {
    await expect(
      listModels({ provider: 'gemini', apiKey: '', model: '', baseUrl: 'https://x' }),
    ).rejects.toBeInstanceOf(AiInkError);
  });
});

describe('error messages never lose the reason', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads a plain-string rejection, which is what the native client throws', () => {
    expect(describeFetchFailure('net::ERR_NAME_NOT_RESOLVED')).toBe('net::ERR_NAME_NOT_RESOLVED');
  });

  it('reads a nested permission object instead of printing undefined', () => {
    expect(
      describeFetchFailure({ error: { message: 'http permission denied' } }),
    ).toBe('http permission denied');
  });

  it('falls back to a readable sentence rather than "(undefined)"', () => {
    const text = describeFetchFailure(undefined);
    expect(text).toBe('bilinmeyen hata');
    expect(text).not.toContain('undefined');
  });

  it('names the server that could not be reached', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('failed to connect');
      }) as unknown as typeof fetch,
    );

    await expect(
      recognizeInkWithAi(
        strokes,
        { provider: 'compatible', apiKey: 'k', model: 'm', baseUrl: 'https://evren-llmapi.ssyz.org.tr/v1' },
        fakePng,
      ),
    ).rejects.toThrow(/evren-llmapi\.ssyz\.org\.tr/);
  });

  it('extracts the host even from a malformed address', () => {
    expect(endpointHost('https://example.com/v1')).toBe('example.com');
    expect(endpointHost('example.com/v1')).toBe('example.com');
    expect(endpointHost('')).toBe('');
  });
});

describe('a custom server whose models declare nothing', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps undeclared models as unknown instead of hiding them as text-only', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({ data: [{ id: 'deepseek-v4.1-flash' }, { id: 'gpt-4o' }] }),
      })) as unknown as typeof fetch,
    );

    const models = await listModels({
      provider: 'compatible',
      apiKey: 'k',
      model: '',
      baseUrl: 'https://evren-llmapi.ssyz.org.tr/v1',
    });

    const custom = models.find((item) => item.id === 'deepseek-v4.1-flash')!;
    // Not "no": the server said nothing, and calling it text-only hid the model the user
    // had just configured.
    expect(custom.vision).toBe('unknown');
    // A name that plainly reads images still ranks first.
    expect(models[0]!.id).toBe('gpt-4o');
    expect(models[0]!.vision).toBe('yes');
  });
});

describe('an empty answer explains why', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('names the token limit rather than a blank failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({ choices: [{ message: { content: '' }, finish_reason: 'length' }] }),
      })) as unknown as typeof fetch,
    );

    await expect(
      recognizeInkWithAi(
        strokes,
        { provider: 'compatible', apiKey: 'k', model: 'm', baseUrl: 'https://x' },
        fakePng,
      ),
    ).rejects.toThrow(/token sınırına takıldı/);
  });

  it('reads a content-parts answer, which some vision servers return', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            choices: [{ message: { content: [{ type: 'text', text: '\\frac{a}{b}' }] } }],
          }),
      })) as unknown as typeof fetch,
    );

    const result = await recognizeInkWithAi(
      strokes,
      { provider: 'compatible', apiKey: 'k', model: 'm', baseUrl: 'https://x' },
      fakePng,
    );
    expect(result.latex).toBe('\\frac{a}{b}');
  });
});
