import { afterReading, findActiveElection, findCurrentReading } from '@/domain/cycle';
import type { Cycle } from '@/domain/types';
import { NamePrompt } from '@/features/auth/NamePrompt';
import { useCycles } from '@/features/club/use-club';
import { DrawGate } from '@/features/draw/DrawGate';
import { EmptyState } from '@/ui/EmptyState';
import { Notice } from '@/ui/Notice';
import { Page } from '@/ui/Page';
import { Loading } from '@/ui/Spinner';
import { describeError } from '@/ui/describe-error';

import { CurrentReading } from './CurrentReading';
import { NextReadingSection } from './NextReadingSection';

function ReadingOverview({ cycles }: { cycles: readonly Cycle[] }) {
  const reading = findCurrentReading(cycles);
  // A round opened while the book is still read leads the page, so nobody
  // misses the call to nominate (or vote) for the next one.
  const roundFirst = reading !== null && findActiveElection(cycles) !== null;
  return (
    <>
      <NamePrompt />
      {roundFirst && <NextReadingSection cycles={cycles} lead />}
      {reading?.winner ? (
        <CurrentReading
          cycle={reading}
          winner={reading.winner}
          after={afterReading(cycles, reading)}
        />
      ) : (
        <EmptyState title="Nenhuma leitura em andamento">
          Quando o clube escolher a próxima leitura, ela aparece aqui.
        </EmptyState>
      )}
      {!roundFirst && <NextReadingSection cycles={cycles} />}
      <DrawGate cycles={cycles} />
    </>
  );
}

export function ReadingPage() {
  const cycles = useCycles();
  return (
    <Page title="Lendo" titleOnPhones={false}>
      {cycles.status === 'loading' && <Loading />}
      {cycles.status === 'error' && (
        <Notice tone="error" title="Não foi possível abrir a leitura atual">
          {describeError(cycles.error)}
        </Notice>
      )}
      {cycles.status === 'ready' && <ReadingOverview cycles={cycles.value} />}
    </Page>
  );
}
