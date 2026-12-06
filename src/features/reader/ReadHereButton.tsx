import { useState } from 'react';

import { readerPath } from '@/app/paths';
import type { PdfLanguage } from '@/domain/pdf';
import type { CycleId } from '@/domain/types';
import { LinkButton } from '@/ui/Button';
import type { ButtonVariant } from '@/ui/button-class';
import { OpenBookIcon } from '@/ui/icons';

import { enterFullscreenIfWanted } from './fullscreen';
import { bookKey, LANGUAGE_NAMES } from './languages';
import { loadPage } from './prefs';

interface ReadHereButtonProps {
  cycleId: CycleId;
  /** Which of the reading's PDFs it opens: the one in Portuguese, unless told otherwise. */
  language?: PdfLanguage;
  variant?: ButtonVariant;
  compact?: boolean;
}

/**
 * Opens a reading's PDF on the site, at the page this device left it, and
 * says which language it is in. The click also asks for the whole screen:
 * browsers grant it only to a gesture.
 */
export function ReadHereButton({
  cycleId,
  language = 'pt',
  variant = 'primary',
  compact = false,
}: ReadHereButtonProps) {
  const [stoppedAt] = useState(() => loadPage(bookKey(cycleId, language)));
  const resuming = stoppedAt !== null && stoppedAt > 1;
  const name = LANGUAGE_NAMES[language];
  return (
    <LinkButton
      to={readerPath(cycleId, language)}
      variant={variant}
      compact={compact}
      onClick={enterFullscreenIfWanted}
    >
      <OpenBookIcon width={18} height={18} />
      {resuming ? `Continuar na página ${String(stoppedAt)} em ${name}` : `Ler em ${name}`}
    </LinkButton>
  );
}
