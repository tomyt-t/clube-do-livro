import type { ReactNode } from 'react';

import { cx } from '@/ui/cx';
import { ChevronLeftIcon, ChevronRightIcon, ExpandIcon, ShrinkIcon } from '@/ui/icons';

import type { ReaderPrefs } from './prefs';
import styles from './Reader.module.css';
import type { Bars } from './use-reader';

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

interface PagesChoiceProps {
  prefs: ReaderPrefs;
  onPrefs: (change: Partial<ReaderPrefs>) => void;
}

/** One page at a time or two side by side; with two, whether the page turns over. */
function PagesChoice({ prefs, onPrefs }: PagesChoiceProps) {
  return (
    <div className={styles.choices}>
      <select
        className={styles.select}
        aria-label="Páginas na tela"
        value={prefs.pages}
        onChange={(event) => {
          onPrefs({ pages: event.target.value === '2' ? 2 : 1 });
        }}
      >
        <option value={1}>Uma página</option>
        <option value={2}>Duas páginas</option>
      </select>
      {prefs.pages === 2 && (
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={prefs.turnAnimation}
            onChange={(event) => {
              onPrefs({ turnAnimation: event.target.checked });
            }}
          />
          Animação
        </label>
      )}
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

/** Leaving, the book's title, and how the pages show. */
export function TopBar({ bars, title, prefs, onPrefs, fullscreen, onClose }: TopBarProps) {
  return (
    <header className={cx(styles.bar, styles.top)} {...barProps(bars)}>
      <button type="button" className={styles.back} onClick={onClose}>
        <ChevronLeftIcon width={18} height={18} />
        Voltar
      </button>
      <p className={styles.title}>{title}</p>
      <PagesChoice prefs={prefs} onPrefs={onPrefs} />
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
