import * as Menu from '@radix-ui/react-dropdown-menu';
import {
  ImagePlus,
  ChevronDown,
  Ellipsis,
  Scan,
  Bot,
  Download,
  HelpCircle,
  Languages,
  PanelsTopLeft,
  LayoutTemplate,
  Moon,
  PanelRight,
  Search,
  Sun,
  Upload,
  Wifi,
} from 'lucide-react';
import { useStore } from '../../state/store';
import { BoardTitle } from './BoardTitle';
import { SaveStatus } from './SaveStatus';
import { InsertImageButton } from './InsertImageButton';
import { IconButton } from '../ui/IconButton';
import { Button } from '../ui/Button';
import { useT } from '../../i18n/useT';
import { aiConfigured } from '../../domain/aiInk';

export function TopBar() {
  const toggleFocus = useStore((s) => s.toggleFocus);
  // Read once per render: the button lights up as soon as a key is saved, which is the
  // only signal that handwriting recognition will actually reach a model.
  const aiReady = aiConfigured();
  const sidebar = useStore((s) => s.sidebar);
  const setSidebar = useStore((s) => s.setSidebar);
  const theme = useStore((s) => s.theme);
  const toggleTheme = useStore((s) => s.toggleTheme);
  const openDialog = useStore((s) => s.openDialog);
  const openPalette = useStore((s) => s.openPalette);
  const inspectorOpen = useStore((s) => s.inspectorOpen);
  const toggleInspector = useStore((s) => s.toggleInspector);
  const doc = useStore((s) => s.doc);
  const lang = useStore((s) => s.lang);
  const toggleLang = useStore((s) => s.toggleLang);
  const syncHost = useStore((s) => s.syncHost);
  const t = useT();

  const appName = import.meta.env.VITE_APP_NAME ?? 'Drawizz';

  return (
    <header className="topbar">
      <div className="brand" role="img" aria-label={appName}>
        <img
          className="brand-wordmark"
          src={theme === 'light' ? '/brand/wordmark-dark.png' : '/brand/wordmark-light.png'}
          alt=""
          aria-hidden="true"
          draggable={false}
        />
      </div>

      <div className="topbar-divider" aria-hidden="true" />

      <button
        type="button"
        className={`boards-btn ${sidebar === 'boards' ? 'is-active' : ''}`}
        aria-label={t('topbar.boards')}
        aria-expanded={sidebar === 'boards'}
        aria-controls="boards-panel"
        onClick={() => setSidebar(sidebar === 'boards' ? null : 'boards')}
      >
        <PanelsTopLeft size={17} aria-hidden="true" />
        <span>{t('topbar.boards')}</span>
        <ChevronDown size={13} aria-hidden="true" />
      </button>

      <span className="studio-slash" aria-hidden="true">
        /
      </span>
      <BoardTitle />
      {doc ? <SaveStatus /> : null}

      <div className="topbar-spacer" />
      <div className="topbar-actions">
        <IconButton label={t('palette.title')} shortcut="Ctrl K" onClick={() => openPalette()}>
          <Search size={17} aria-hidden="true" />
        </IconButton>
        <Button
          className="studio-templates"
          variant="ghost"
          icon={<LayoutTemplate size={17} />}
          onClick={() => openDialog('templates')}
          aria-label={t('templates.button')}
        >
          {t('templates.button')}
        </Button>
        <div className="studio-media">
          <InsertImageButton />
          <IconButton label={t('topbar.import')} onClick={() => openDialog('import')}>
            <Upload size={17} />
          </IconButton>
        </div>
        <IconButton
          className="studio-theme"
          label={theme === 'dark' ? t('topbar.themeToLight') : t('topbar.themeToDark')}
          onClick={toggleTheme}
        >
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </IconButton>
        <Menu.Root modal={false}>
          <Menu.Trigger
            className="icon-btn studio-more"
            aria-label={t('studio.more')}
            data-tip={t('studio.more')}
          >
            <Ellipsis size={19} />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content
              className="studio-menu"
              align="end"
              sideOffset={10}
              collisionPadding={10}
              onCloseAutoFocus={(event) => {
                if (useStore.getState().dialog || useStore.getState().paletteOpen)
                  event.preventDefault();
              }}
            >
              <Menu.Item className="compact-only" onSelect={() => openPalette()}>
                <Search />
                {t('palette.title')}
              </Menu.Item>
              <Menu.Item className="compact-only" onSelect={() => openDialog('import')}>
                <Upload />
                {t('topbar.import')}
              </Menu.Item>
              <Menu.Item
                className="compact-only"
                onSelect={() => document.getElementById('studio-image')?.click()}
              >
                <ImagePlus />
                {t('image.insert')}
              </Menu.Item>
              <Menu.Item onSelect={toggleFocus}>
                <Scan />
                {t('studio.focus')}
                <kbd>F</kbd>
              </Menu.Item>
              <Menu.Item onSelect={() => openDialog('sync')}>
                <Wifi />
                {t('topbar.sync')}
                {syncHost && <i />}
              </Menu.Item>
              <Menu.Item onSelect={() => openDialog('aiInk')}>
                <Bot />
                {t('ai.title')}
                {aiReady && <i />}
              </Menu.Item>
              <Menu.Separator />
              <Menu.Item className="compact-only" onSelect={toggleTheme}>
                {theme === 'dark' ? <Sun /> : <Moon />}
                {theme === 'dark' ? t('topbar.themeToLight') : t('topbar.themeToDark')}
              </Menu.Item>
              <Menu.Item onSelect={toggleLang}>
                <Languages />
                {lang === 'en' ? t('topbar.switchToTr') : t('topbar.switchToEn')}
              </Menu.Item>
              <Menu.Item onSelect={() => openDialog('help')}>
                <HelpCircle />
                {t('topbar.help')}
                <kbd>?</kbd>
              </Menu.Item>
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
        <Button
          variant="primary"
          icon={<Download size={16} />}
          onClick={() => openDialog('export')}
          className="studio-export"
          aria-label={t('topbar.export')}
        >
          {t('topbar.export')}
        </Button>
        <div className="topbar-divider" aria-hidden="true" />
        <IconButton
          label={inspectorOpen ? t('topbar.hideInspector') : t('topbar.showInspector')}
          aria-controls="inspector-panel"
          aria-expanded={inspectorOpen}
          onClick={toggleInspector}
          active={inspectorOpen}
        >
          <PanelRight size={17} aria-hidden="true" />
        </IconButton>
      </div>
    </header>
  );
}
