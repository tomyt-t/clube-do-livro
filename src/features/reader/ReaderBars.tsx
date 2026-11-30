import type { ReactNode } from 'react';

import { cx } from '@/ui/cx';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ExpandIcon,
  ShrinkIcon,
  TextCloserIcon,
} from '@/ui/icons';

import { READER_THEMES, type ReaderPrefs, type ReaderTheme } from './prefs';
import styles from './Reader.module.css';
import type { Bars } from './use-reader';

const THEME_NAMES: Record<ReaderTheme, string> = {
  paper: 'Papel',
  white: 'Claro',
  night: 'Noite',
};

interface IconButtonProps {
  label: string;
  /** For switches: whether it is on. */
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}

function IconButton({ label, pressed, disabled = false, onClick, children }: IconButtonProps) {
  return (
    <button
      type="button"
      className={styles.iconButton}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

interface ThemeChoiceProps {
  value: ReaderTheme;
  onChange: (theme: ReaderTheme) => void;
}

/** Three swatches, each the colour of its page. */
function ThemeChoice({ value, onChange }: ThemeChoiceProps) {
  return (
    <div className={styles.themes} role="group" aria-label="Cor da página">
      {READER_THEMES.map((theme) => (
        <button
          key={theme}
          type="button"
          className={styles.swatch}
          data-swatch={theme}
          aria-label={THEME_NAMES[theme]}
          title={THEME_NAMES[theme]}
          aria-pressed={theme === value}
          onClick={() => {
            onChange(theme);
          }}
        />
      ))}
    </div>
  );
}

/** Bars stay while the pointer or the keyboard is on them. */
function barProps(bars: Bars) {
  return {
    'data-shown': bars.shown,
    onPointerEnter: bars.hold,
    onPointerLeave: bars.show,
    onFocus: bars.hold,
    onBlur: bars.show,
  };
}

interface TopBarProps {
  bars: Bars;
  title: string;
  prefs: ReaderPrefs;
  onPrefs: (change: Partial<ReaderPrefs>) => void;
  fullscreen: { active: boolean; available: boolean; toggle: () => boolean };
  onClose: () => void;
}

/** Leaving, the book's title, and how the page looks. */
export function TopBar({ bars, title, prefs, onPrefs, fullscreen, onClose }: TopBarProps) {
  return (
    <header className={cx(styles.bar, styles.top)} {...barProps(bars)}>
      <button type="button" className={styles.back} onClick={onClose}>
        <ChevronLeftIcon width={18} height={18} />
        Voltar
      </button>
      <p className={styles.title}>{title}</p>
      <ThemeChoice
        value={prefs.theme}
        onChange={(theme) => {
          onPrefs({ theme });
        }}
      />
      <IconButton
        label={prefs.trim ? 'Mostrar as margens da página' : 'Aproximar o texto'}
        pressed={prefs.trim}
        onClick={() => {
          onPrefs({ trim: !prefs.trim });
        }}
      >
        <TextCloserIcon width={20} height={20} />
      </IconButton>
      {fullscreen.available && (
        <IconButton
          label={fullscreen.active ? 'Sair da tela cheia' : 'Tela cheia'}
          pressed={fullscreen.active}
          onClick={() => {
            onPrefs({ fullscreen: fullscreen.toggle() });
          }}
        >
          {fullscreen.active ? (
            <ShrinkIcon width={20} height={20} />
          ) : (
            <ExpandIcon width={20} height={20} />
          )}
        </IconButton>
      )}
    </header>
  );
}

interface BottomBarProps {
  bars: Bars;
  page: number;
  pages: number;
  onPage: (page: number) => void;
  onTurn: (leaves: number) => void;
}

/** Where the reading is in the book, and a way to jump anywhere in it. */
export function BottomBar({ bars, page, pages, onPage, onTurn }: BottomBarProps) {
  const position = `Página ${String(page)} de ${String(pages)}`;
  return (
    <footer className={cx(styles.bar, styles.bottom)} {...barProps(bars)}>
      <IconButton
        label="Página anterior"
        disabled={page <= 1}
        onClick={() => {
          onTurn(-1);
        }}
      >
        <ChevronLeftIcon width={20} height={20} />
      </IconButton>
      <input
        type="range"
        className={styles.slider}
        min={1}
        max={pages}
        step={1}
        value={page}
        aria-label="Página"
        aria-valuetext={position}
        onChange={(event) => {
          onPage(Number(event.target.value));
        }}
      />
      <IconButton
        label="Próxima página"
        disabled={page >= pages}
        onClick={() => {
          onTurn(1);
        }}
      >
        <ChevronRightIcon width={20} height={20} />
      </IconButton>
      <p className={styles.position}>{position}</p>
    </footer>
  );
}
