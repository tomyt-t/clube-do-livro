import { useMemo } from 'react';

import { PATHS } from '@/app/paths';
import { findCurrentReading } from '@/domain/cycle';
import { planOf } from '@/domain/schedule';
import type { Cycle } from '@/domain/types';
import { useCycles } from '@/features/club/use-club';
import { LinkButton } from '@/ui/Button';
import { describeError } from '@/ui/describe-error';
import { EmptyState } from '@/ui/EmptyState';
import { Notice } from '@/ui/Notice';
import { Page } from '@/ui/Page';
import { Loading } from '@/ui/Spinner';

import { ClosingMeeting } from './ClosingMeeting';

/** The meeting that closes the book being read, once its calendar is known. */
function MeetingsOverview({ cycles }: { cycles: readonly Cycle[] }) {
  const reading = findCurrentReading(cycles);
  // The same plan while the reading is the same: the week's days come from it.
  const plan = useMemo(() => (reading ? planOf(reading) : null), [reading]);
  if (!reading?.winner) {
    return (
      <EmptyState title="Nenhuma leitura em andamento">
        Quando o clube estiver lendo um livro, a reunião que fecha a leitura é combinada aqui.
      </EmptyState>
    );
  }
  if (!plan) {
    return (
      <EmptyState
        title="A reunião espera o número de páginas"
        action={
          <LinkButton to={PATHS.reading} variant="secondary" compact>
            Ir para Lendo
          </LinkButton>
        }
      >
        Com as páginas do livro, o site calcula quando a leitura termina e abre os dias para marcar.
      </EmptyState>
    );
  }
  return <ClosingMeeting cycle={reading} winner={reading.winner} plan={plan} />;
}

export function MeetingsPage() {
  const cycles = useCycles();
  return (
    <Page title="Reuniões">
      {cycles.status === 'loading' && <Loading />}
      {cycles.status === 'error' && (
        <Notice tone="error" title="Não foi possível abrir as reuniões">
          {describeError(cycles.error)}
        </Notice>
      )}
      {cycles.status === 'ready' && <MeetingsOverview cycles={cycles.value} />}
    </Page>
  );
}
