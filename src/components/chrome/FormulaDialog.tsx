import { useMemo, useRef, useState } from 'react';
import { Brain, Code2, MessageSquareText, PenLine, Sigma, Sparkles } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { FormulaCanvas } from './FormulaCanvas';
import { useStore } from '../../state/store';
import { useLang, useT } from '../../i18n/useT';
import { createFormula } from '../../domain/factory';
import {
  FORMULA_MAX_FONT,
  FORMULA_MAX_LENGTH,
  FORMULA_MIN_FONT,
  formulaSize,
  layoutFormula,
} from '../../domain/formula';
import {
  normalizeFormulaInput,
  SPOKEN_EXAMPLES_EN,
  SPOKEN_EXAMPLES_TR,
} from '../../domain/spokenMath';
import { defaultStyle, inkForTheme } from '../../domain/factory';
import { FormulaPreview } from './FormulaPreview';
import { expandShortcuts, shortcutNames } from '../../domain/shortcuts';
import { learnedCount, rememberSymbol } from '../../domain/learnedInk';
import type { DrawnStroke } from '../../domain/handwriting';

const TOOLS = [
  ['presets', Sigma],
  ['shortcuts', Code2],
  ['examples', MessageSquareText],
  ['write', PenLine],
] as const;

const PRESETS = [
  ['integral', '\\int_{0}^{1} x^2\\,dx', 'x^2'],
  ['double', '\\iint_D f(x,y)\\,dA', 'f(x,y)'],
  ['fraction', '\\frac{a}{b}', 'a'],
  ['root', '\\sqrt{x^2+1}', 'x^2+1'],
  ['sum', '\\sum_{i=1}^{n} i^2', 'i^2'],
  ['limit', '\\lim_{x\\to 0}\\frac{\\sin x}{x}', '\\frac{\\sin x}{x}'],
  ['derivative', '\\frac{d}{dx} f(x)', 'f(x)'],
  ['matrix', '\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}', 'a&b'],
] as const;

export function FormulaDialog() {
  const closeDialog = useStore((s) => s.closeDialog);
  const openDialog = useStore((s) => s.openDialog);
  const addElementsCommit = useStore((s) => s.addElementsCommit);
  const anchor = useStore((s) => s.formulaAnchor);
  const editingId = useStore((s) => s.formulaEditingId);
  const updateElement = useStore((s) => s.updateElement);
  const penColor = useStore((s) => s.penColor);
  const theme = useStore((s) => s.theme);
  const t = useT();
  const lang = useLang();

  /**
   * The formula being edited, read once on open.
   *
   * The dialog reopens on double-click with the stored source and size filled in, so a
   * placed formula stays a live object instead of a finished picture.
   */
  const editing = useMemo(() => {
    if (!editingId) return null;
    const el = useStore.getState().doc?.elements[editingId];
    return el && el.type === 'formula' ? el : null;
  }, [editingId]);

  const [text, setText] = useState(() => editing?.spoken ?? editing?.source ?? '');
  const input = useRef<HTMLTextAreaElement>(null);
  const [tool, setTool] = useState<(typeof TOOLS)[number][0]>('presets');
  const [translate, setTranslate] = useState(!editing || Boolean(editing.spoken));
  const [sizeText, setSizeText] = useState(String(editing?.fontSize ?? 32));
  const fontSize = Math.max(FORMULA_MIN_FONT, Math.min(FORMULA_MAX_FONT, Number(sizeText) || 32));
  const [drawn, setDrawn] = useState(false);
  const [drawnConfidence, setDrawnConfidence] = useState<number | null>(null);
  const [drawnAlternatives, setDrawnAlternatives] = useState<string[]>([]);
  const [drawnStrokes, setDrawnStrokes] = useState<DrawnStroke[]>([]);
  const [drawnReading, setDrawnReading] = useState('');
  const [learned, setLearned] = useState(() => learnedCount());
  const [learnNote, setLearnNote] = useState<'saved' | 'skipped' | null>(null);
  const [aiError, setAiError] = useState('');
  const [expanded, setExpanded] = useState(false);

  const examples = lang === 'tr' ? SPOKEN_EXAMPLES_TR : SPOKEN_EXAMPLES_EN;

  const compiled = useMemo(() => {
    const source = expandShortcuts(text.trim());
    if (translate && source.length <= FORMULA_MAX_LENGTH) return normalizeFormulaInput(source);
    return { source, understood: [], unknown: [] };
  }, [text, translate]);
  const spoken = compiled.understood.length ? text.trim() : undefined;
  const layout = compiled.source ? layoutFormula(compiled.source, fontSize) : null;
  const error = layout?.error;
  const tooLong = Math.max(text.trim().length, compiled.source.length) > FORMULA_MAX_LENGTH;
  const command = error?.detail.match(/\\[a-zA-Z]+/)?.[0];
  const issue = tooLong
    ? t('formula.tooLong', { max: FORMULA_MAX_LENGTH })
    : !error
      ? ''
      : error.id === 'UndefinedControlSequence' && command
        ? t('formula.badCommand', { command })
        : /Brace|ExtraClose|MissingOpen/.test(error.id)
          ? t('formula.braces')
          : /Arg/.test(error.id)
            ? t('formula.missing')
            : t('formula.invalid');
  const canInsert = Boolean(
    layout && !issue && sizeText && +sizeText >= FORMULA_MIN_FONT && +sizeText <= FORMULA_MAX_FONT,
  );

  function insertSnippet(code: string, placeholder?: string) {
    const field = input.current!;
    // Mixing a LaTeX snippet into a phrase would turn the surrounding words
    // into variables. Convert that phrase first and append to the result.
    const replaceAll = field.selectionStart === 0 && field.selectionEnd === text.length;
    const value = spoken ? compiled.source : text;
    const start = replaceAll ? 0 : spoken ? value.length : field.selectionStart;
    const end = spoken ? value.length : field.selectionEnd;
    const before = value.slice(0, start);
    const after = value.slice(end);
    const prefix = before && !/\s$/.test(before) ? before + ' ' : before;
    const suffix = after && !/^\s/.test(after) ? ' ' + after : after;
    setText(prefix + code + suffix);
    setTranslate(false);
    const pos = prefix.length + (placeholder ? code.lastIndexOf(placeholder) : code.length);
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(pos, pos + (placeholder?.length ?? 0));
    });
  }

  const insert = () => {
    if (!canInsert) return;
    // A corrected drawing teaches the recogniser by itself: the user already said what the
    // shape means, and asking them to press a second button for the same fact is noise.
    // Only a correction counts — accepting the first reading must not lock a wrong guess in.
    if (
      drawn &&
      drawnStrokes.length > 0 &&
      drawnReading &&
      compiled.source.trim() !== drawnReading
    ) {
      rememberSymbol(drawnStrokes, compiled.source.trim());
    }

    // Editing an existing formula replaces its source and size in place: the board keeps
    // the element's position, colour and angle, and the edit is one undo step.
    if (editingId) {
      updateElement(editingId, (el) =>
        el.type === 'formula'
          ? {
              ...el,
              source: compiled.source,
              spoken,
              ...(compiled.source !== el.source || fontSize !== el.fontSize
                ? formulaSize(compiled.source, fontSize)
                : {}),
              fontSize,
            }
          : el,
      );
      closeDialog();
      return;
    }

    if (!anchor) return;
    const el = createFormula(
      anchor.x,
      anchor.y,
      compiled.source,
      defaultStyle(penColor ?? inkForTheme(theme)),
      fontSize,
      spoken,
    );
    addElementsCommit([el], { select: true });
    closeDialog();
  };

  /** Teaches the recogniser how this hand builds the symbol shown in the field. */
  const teach = () => {
    const saved = rememberSymbol(drawnStrokes, compiled.source.trim());
    setLearned(learnedCount());
    setLearnNote(saved === null ? 'skipped' : 'saved');
  };

  const footer = (
    <div className="dialog-footer-actions dialog-footer-actions-end">
      <Button variant="ghost" onClick={closeDialog}>
        {t('common.cancel')}
      </Button>
      <Button
        variant="primary"
        icon={<Sigma size={14} aria-hidden="true" />}
        onClick={insert}
        disabled={!canInsert}
      >
        {editingId ? t('formula.update') : t('formula.insert')}
      </Button>
    </div>
  );

  return (
    <Dialog
      title={editingId ? t('formula.editTitle') : t('formula.title')}
      description={t('formula.description')}
      onClose={closeDialog}
      width="lg"
      footer={footer}
    >
      <div className="formula-dialog">
        <div className="formula-preview" aria-label={t('formula.preview')} aria-live="polite">
          {issue ? (
            <p className="formula-issue" role="alert">
              {issue}
            </p>
          ) : layout ? (
            <FormulaPreview source={compiled.source} fontSize={fontSize} />
          ) : (
            <button
              type="button"
              className="formula-sample"
              onClick={() => insertSnippet(PRESETS[0][1], 'x^2')}
            >
              <FormulaPreview source={PRESETS[0][1]} fontSize={29} />
              <span>{t('formula.try')}</span>
            </button>
          )}
        </div>
        <div className="formula-controls">
          <label htmlFor="formula-input" className="formula-input-label">
            {t('formula.inputLabel')}
          </label>
          <label className="formula-toggle">
            <input
              type="checkbox"
              checked={translate}
              onChange={(event) => setTranslate(event.target.checked)}
            />
            {t('formula.spokenMode')}
          </label>
          <label className="formula-size">
            <span>{t('formula.size')}</span>
            <input
              className="number-input"
              type="number"
              min={FORMULA_MIN_FONT}
              max={FORMULA_MAX_FONT}
              value={sizeText}
              onChange={(event) => setSizeText(event.target.value)}
              onBlur={() => setSizeText(String(fontSize))}
            />
          </label>
        </div>
        <textarea
          ref={input}
          id="formula-input"
          className="formula-input"
          value={text}
          rows={2}
          spellCheck={false}
          autoCapitalize="off"
          aria-invalid={Boolean(issue)}
          placeholder={t('formula.placeholder')}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              insert();
            }
          }}
          autoFocus
        />
        {compiled.source && compiled.source !== text.trim() && (
          <div className="formula-source">
            <code>{compiled.source}</code>
            <button
              type="button"
              onClick={() => {
                setText(compiled.source);
                setTranslate(false);
                input.current?.focus();
              }}
            >
              {t('formula.editLatex')}
            </button>
          </div>
        )}
        {compiled.unknown.length > 0 && (
          <p className="formula-note formula-note-warn">
            {t('formula.unknown', { words: compiled.unknown.join(', ') })}
          </p>
        )}

        <div className="formula-tools" role="group" aria-label={t('formula.tools')}>
          {TOOLS.map(([id, Icon]) => (
            <button type="button" key={id} aria-pressed={tool === id} onClick={() => setTool(id)}>
              <Icon size={15} aria-hidden="true" />
              {t(`formula.${id}`)}
            </button>
          ))}
        </div>
        {tool === 'presets' && (
          <div className="formula-presets">
            {PRESETS.map(([id, latex, placeholder]) => (
              <button
                key={id}
                type="button"
                className="formula-preset"
                aria-label={t(`formula.${id}`)}
                title={latex}
                onClick={() => insertSnippet(latex, placeholder)}
              >
                <FormulaPreview source={latex} fontSize={18} />
                <span>{t(`formula.${id}`)}</span>
              </button>
            ))}
          </div>
        )}
        {tool === 'shortcuts' && (
          <div className="formula-shortcuts">
            <span className="formula-note">{t('formula.shortcutHelp')}</span>
            <div className="formula-shortcut-list">
              {shortcutNames().map((code) => (
                <button
                  key={code}
                  type="button"
                  className="formula-shortcut"
                  onClick={() => {
                    // Select the first editable argument for structural commands.
                    if (code === '//frac') insertSnippet('\\frac{a}{b}', 'a');
                    else if (code === '//sqrt') insertSnippet('\\sqrt{x}', 'x');
                    else if (code === '//root') insertSnippet('\\sqrt[3]{x}', 'x');
                    else insertSnippet(code);
                  }}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>
        )}
        {tool === 'examples' && (
          <div className="formula-example-list">
            {examples.map((example) => (
              <button
                key={example}
                type="button"
                className="formula-example"
                onClick={() => {
                  setText(example);
                  setTranslate(true);
                  input.current?.focus();
                }}
              >
                {example}
              </button>
            ))}
          </div>
        )}
        <div className="formula-draw" hidden={tool !== 'write'}>
          <FormulaCanvas
            expanded={expanded}
            onToggleExpanded={() => setExpanded((value) => !value)}
            onOpenSettings={() => openDialog('aiInk')}
            onError={(message) => setAiError(message)}
            onRecognized={(latex, confidence, alternatives, strokes) => {
              // The reading fills the field rather than inserting straight away: the user
              // corrects anything the recogniser got wrong before it reaches the board.
              setText(latex);
              setTranslate(false);
              setDrawn(true);
              setDrawnConfidence(confidence);
              setDrawnAlternatives(alternatives);
              setDrawnStrokes(strokes);
              setDrawnReading(latex.trim());
              setLearnNote(null);
              setAiError('');
            }}
          />
          {aiError ? <p className="formula-note formula-note-warn">{aiError}</p> : null}
          {drawn && drawnConfidence !== null ? (
            <p className="formula-note">
              <Sparkles size={12} aria-hidden="true" />
              {t('formula.drawResult', { percent: Math.round(drawnConfidence * 100) })}
            </p>
          ) : null}
          {drawnAlternatives.length > 0 ? (
            <div className="formula-alternatives">
              <span className="control-label">{t('formula.drawAlternatives')}</span>
              <div className="formula-alternative-list">
                {drawnAlternatives.map((candidate) => (
                  <button
                    key={candidate}
                    type="button"
                    className="formula-alternative"
                    onClick={() => {
                      setText(candidate);
                      setDrawnAlternatives([]);
                    }}
                  >
                    <FormulaPreview source={candidate} fontSize={26} />
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {drawn && drawnStrokes.length > 0 && compiled.source.trim() ? (
            <div className="formula-learn">
              <Button
                size="sm"
                variant="ghost"
                icon={<Brain size={13} aria-hidden="true" />}
                onClick={teach}
              >
                {t('formula.learnShape')}
              </Button>
              {learnNote === 'saved' ? (
                <span className="formula-learn-note">
                  {t('formula.learnSaved', { count: learned })}
                </span>
              ) : null}
              {learnNote === 'skipped' ? (
                <span className="formula-learn-note formula-learn-warn">
                  {t('formula.learnSkipped')}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}
