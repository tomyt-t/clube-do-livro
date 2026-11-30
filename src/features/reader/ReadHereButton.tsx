import { useState } from 'react';

import { readerPath } from '@/app/paths';
import type { CycleId } from '@/domain/types';
import { LinkButton } from '@/ui/Button';
import type { ButtonVariant } from '@/ui/button-class';
import { OpenBookIcon } from '@/ui/icons';

import { enterFullscreenIfWanted } from './fullscreen';
import { loadPage } from './prefs';

interface ReadHereButtonProps {
  cycleId: CycleId;
  variant?: ButtonVariant;
  compact?: boolean;
}

/**
 * Opens a reading's PDF on the site, at the page this device left it. The
 * click also asks for the whole screen: browsers grant it only to a gesture.
 */
export function ReadHereButton({
  cycleId,
  variant = 'primary',
  compact = false,
}: ReadHereButtonProps) {
  const [stoppedAt] = useState(() => loadPage(cycleId));
  const resuming = stoppedAt !== null && stoppedAt > 1;
  return (
    <LinkButton
      to={readerPath(cycleId)}
      variant={variant}
      compact={compact}
      onClick={enterFullscreenIfWanted}
    >
      <OpenBookIcon width={18} height={18} />
      {resuming ? `Continuar na página ${String(stoppedAt)}` : 'Ler aqui'}
    </LinkButton>
  );
}
