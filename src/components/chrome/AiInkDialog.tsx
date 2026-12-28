import { useEffect, useState } from 'react';
import { Bot, Check, ExternalLink, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { useStore } from '../../state/store';
import { useT } from '../../i18n/useT';
import {
  AI_PRESETS,
  aiConfig,
  describeFetchFailure,
  listModels,
  recognizeInkWithAi,
  saveAiConfig,
  type AiProvider,
  type AvailableModel,
} from '../../domain/aiInk';
import type { DrawnStroke } from '../../domain/handwriting';

/** A small drawing with an unmistakable answer, used to prove the key works. */
function testStrokes(): DrawnStroke[] {
  return [
    {
      points: [
        { x: 40, y: 30 },
        { x: 34, y: 60 },
        { x: 34, y: 100 },
      ],
    },
    {
      points: [
        { x: 20, y: 128 },
        { x: 70, y: 130 },
      ],
    },
    {
      points: [
        { x: 44, y: 150 },
        { x: 30, y: 175 },
        { x: 46, y: 190 },
        { x: 34, y: 210 },
      ],
    },
  ];
}

/**
 * The AI handwriting model settings.
 *
 * The key lives in this app session only and is never sent anywhere except the
 * provider's own endpoint. "Test" is not decoration: a key that is saved but wrong would
 * otherwise show up as a failed recognition later, when the user is mid-formula.
 */
export function AiInkDialog() {
  const closeDialog = useStore((s) => s.closeDialog);
  const t = useT();
  const [config, setConfig] = useState(() => aiConfig());
  const [status, setStatus] = useState<'idle' | 'testing' | 'ok' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [models, setModels] = useState<AvailableModel[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelError, setModelError] = useState('');
  const [manualModel, setManualModel] = useState(false);

  const preset = AI_PRESETS[config.provider];

  /**
   * Fetches the model list as soon as the key and address are plausible.
   *
   * Asking the provider beats asking the user to remember a model name — that is exactly
   * where a setup silently fails. The manual field stays one tap away for an endpoint whose
   * list is unavailable or filtered.
   */
  const loadModels = async (override?: typeof config) => {
    const target = override ?? config;
    if (!target.apiKey.trim()) return;
    if (target.provider === 'compatible' && !target.baseUrl.trim()) return;
    setLoadingModels(true);
    setModelError('');
    try {
      const list = await listModels(target);
      setModels(list);
      // Adopt a usable model when the configured one is not offered at all. Without this,
      // a saved model name from another provider stayed in place and every request failed.
      const current = target.model.trim();
      const offered = list.some((item) => item.id === current);
      if (!offered) {
        const best = list.find((item) => item.vision === 'yes') ?? list[0];
        if (best) setConfig((value) => ({ ...value, model: best.id }));
      }
    } catch (error) {
      setModels([]);
      setModelError((error as Error).message);
    } finally {
      setLoadingModels(false);
    }
  };

  // Once a key is entered, the list is what the user needs, not a blank text box.
  useEffect(() => {
    if (config.apiKey.trim().length >= 12) void loadModels();
    // Intentionally not re-running on every keystroke of the model field.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.provider, config.baseUrl, config.apiKey]);

  const changeProvider = (provider: AiProvider) => {
    const next = AI_PRESETS[provider];
    setConfig((current) => ({
      ...current,
      provider,
      apiKey: '', // Never send one provider's credential to another.
      // A model name only means something to one provider: keeping "gemini-2.5-flash"
      // after switching to a custom server is how a setup fails with a confusing 404.
      model: next.model,
      baseUrl: next.baseUrl,
    }));
    setStatus('idle');
    setMessage('');
    setModels([]);
    setModelError('');
    setManualModel(false);
  };

  const save = () => {
    saveAiConfig({ ...config, apiKey: config.apiKey.trim(), model: config.model.trim(), baseUrl: config.baseUrl.trim() });
    closeDialog();
  };

  const test = async () => {
    setStatus('testing');
    setMessage('');
    const saved = {
      ...config,
      apiKey: config.apiKey.trim(),
      model: config.model.trim(),
      baseUrl: config.baseUrl.trim(),
    };
    // The test sends a real drawing, so a pass means the model read an image — not merely
    // that the network reached the host. "Cannot connect" and "this model cannot see" are
    // different problems and need different fixes.
    if (!saved.model) {
      setStatus('error');
      setMessage(t('ai.needModel'));
      return;
    }
    saveAiConfig(saved);
    try {
      const result = await recognizeInkWithAi(testStrokes(), saved);
      setStatus('ok');
      setMessage(t('ai.testOk', { latex: result.latex, model: result.model }));
    } catch (error) {
      setStatus('error');
      setMessage(describeFetchFailure(error));
    }
  };

  const clear = () => {
    const cleared = { ...config, apiKey: '' };
    saveAiConfig(cleared);
    setConfig(cleared);
    setStatus('idle');
    setMessage('');
  };

  const footer = (
    <div className="dialog-footer-actions dialog-footer-actions-end">
      <Button variant="ghost" onClick={closeDialog}>
        {t('common.cancel')}
      </Button>
      <Button variant="primary" onClick={save}>
        {t('common.save')}
      </Button>
    </div>
  );

  return (
    <Dialog title={t('ai.title')} description={t('ai.description')} onClose={closeDialog} width="md" footer={footer}>
      <div className="ai-dialog">
        <label className="formula-field">
          <span className="control-label">{t('ai.provider')}</span>
          <select
            className="select-input"
            value={config.provider}
            onChange={(event) => changeProvider(event.target.value as AiProvider)}
          >
            <option value="gemini">{AI_PRESETS.gemini.label}</option>
            <option value="openai">{AI_PRESETS.openai.label}</option>
            <option value="compatible">{AI_PRESETS.compatible.label}</option>
          </select>
        </label>

        <label className="formula-field">
          <span className="control-label">{t('ai.apiKey')}</span>
          <input
            className="text-input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={config.apiKey}
            placeholder={config.provider === 'gemini' ? 'AIza…' : 'sk-…'}
            onChange={(event) => {
              setConfig((current) => ({ ...current, apiKey: event.target.value }));
              setStatus('idle');
            }}
          />
          <span className="ai-hint">{t('ai.keyHint')}</span>
        </label>

        <div className="formula-field">
          <div className="ai-model-head">
            <span className="control-label">{t('ai.model')}</span>
            <button
              type="button"
              className="link-btn ai-model-refresh"
              onClick={() => void loadModels()}
              disabled={loadingModels || !config.apiKey.trim()}
            >
              {loadingModels ? <Loader2 size={11} className="ai-spin" /> : <RefreshCw size={11} />}
              {t('ai.refreshModels')}
            </button>
          </div>

          {models.length > 0 && !manualModel ? (
            <select
              className="select-input"
              value={config.model}
              onChange={(event) => setConfig((current) => ({ ...current, model: event.target.value }))}
            >
              {models.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.id}
                  {item.vision === 'yes' ? ' · ' + t('ai.visionYes') : ''}
                  {item.vision === 'no' ? ' · ' + t('ai.visionNo') : ''}
                </option>
              ))}
            </select>
          ) : (
            <input
              className="text-input"
              spellCheck={false}
              value={config.model}
              placeholder={preset.model || 'model-adı'}
              onChange={(event) => setConfig((current) => ({ ...current, model: event.target.value }))}
            />
          )}

          <div className="ai-model-foot">
            <span className="ai-hint">
              {models.length > 0
                ? t('ai.modelsFound', { count: models.length })
                : loadingModels
                  ? t('ai.modelsLoading')
                  : modelError || t('ai.modelsNeedKey')}
            </span>
            <button
              type="button"
              className="link-btn"
              onClick={() => setManualModel((value) => !value)}
            >
              {manualModel ? t('ai.pickFromList') : t('ai.typeManually')}
            </button>
          </div>
        </div>

        {config.provider === 'compatible' ? (
          <label className="formula-field">
            <span className="control-label">{t('ai.baseUrl')}</span>
            <input
              className="text-input"
              spellCheck={false}
              value={config.baseUrl}
              placeholder="https://sunucu/v1"
              onChange={(event) => setConfig((current) => ({ ...current, baseUrl: event.target.value, apiKey: '' }))}
            />
            <span className="ai-hint">{t('ai.baseUrlHint')}</span>
          </label>
        ) : null}

        {config.provider === 'compatible' ? (
          <span className="ai-hint">{t('ai.customEndpointHint')}</span>
        ) : (
          <a
            className="ai-link"
            href={
              config.provider === 'gemini'
                ? 'https://aistudio.google.com/apikey'
                : 'https://platform.openai.com/api-keys'
            }
            target="_blank"
            rel="noreferrer noopener"
          >
            <ExternalLink size={12} aria-hidden="true" />
            {config.provider === 'gemini' ? t('ai.getKeyGemini') : t('ai.getKeyOpenai')}
          </a>
        )}

        <div className="ai-actions">
          <Button
            size="sm"
            variant="ghost"
            icon={<Bot size={13} aria-hidden="true" />}
            onClick={test}
            disabled={status === 'testing' || !config.apiKey.trim()}
          >
            {status === 'testing' ? t('ai.testing') : t('ai.test')}
          </Button>
          {config.apiKey ? (
            <Button size="sm" variant="ghost" icon={<Trash2 size={13} aria-hidden="true" />} onClick={clear}>
              {t('ai.forgetKey')}
            </Button>
          ) : null}
        </div>

        {status === 'ok' ? (
          <p className="ai-status ai-status-ok">
            <Check size={12} aria-hidden="true" />
            {message}
          </p>
        ) : null}
        {status === 'error' ? <p className="ai-status ai-status-error">{message}</p> : null}

        <p className="ai-note">{t('ai.privacy')}</p>
      </div>
    </Dialog>
  );
}
