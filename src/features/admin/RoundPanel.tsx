import { useId } from 'react';

import { useBackend } from '@/app/services';
import { canEndEmptyRound, isEmptyRoundOver, nextCycleNumber } from '@/domain/cycle';
import { isLetGoSettled, type ConflictGroup, type CycleReview } from '@/domain/review';
import type { Cycle } from '@/domain/types';
import { useCycles, useMemberCount } from '@/features/club/use-club';
import type { Backend } from '@/services/backend';
import { planOf } from '@/domain/schedule';
import { advance, deadlineForNextRound, openNominations, openVoting } from '@/services/election';
import { formatNoon, peopleOutOf, RESPONDED, VOTED } from '@/ui/format';
import { Loading } from '@/ui/Spinner';

import { ActionLine, type LineAction, type LineView } from './ActionLine';
import styles from './AdminPage.module.css';
import { roundOf, titleOf, type Round } from './round';

interface Context {
  backend: Backend;
  cycles: readonly Cycle[];
  members: number;
}

function reviewDetail(conflicts: readonly ConflictGroup[] | null): string {
  if (conflicts === null) return 'Todos responderam. Procurando indicações repetidas.';
  if (conflicts.length === 0) return 'Nenhuma indicação repetida. A votação abre em instantes.';
  return 'Algumas indicações parecem ser a mesma leitura: resolva abaixo antes da votação.';
}

/** Everyone answered: the list is being checked, or waits for the organizer. */
function reviewView(cycle: Cycle, review: CycleReview, { backend }: Context): LineView {
  const flagged = (review.conflicts?.length ?? 0) > 0;
  return {
    headline: `Rodada ${String(cycle.number)}: conferindo indicações`,
    detail: reviewDetail(review.conflicts),
    action: {
      label: 'Abrir a votação agora',
      confirm: {
        title: 'Abrir a votação agora?',
        body: flagged
          ? 'As indicações que parecem repetidas entram separadas na cédula.'
          : 'A cédula fica com todas as indicações, como estão.',
      },
      run: () => openVoting(backend.flow, cycle),
    },
  };
}

/**
 * Nobody nominated and nobody else can: the round can only end, though not
 * while the book before it is still being read (see `canEndEmptyRound`).
 */
function endEmptyAction(cycle: Cycle, { backend, cycles, members }: Context): LineAction {
  return {
    label: 'Encerrar a rodada',
    confirm: {
      title: 'Encerrar a rodada sem leitura?',
      body: 'Ninguém indicou nesta rodada, então não há o que votar. Depois, abra a próxima.',
    },
    run: () => backend.admin.endEmptyRound(cycle.id),
    disabled: !canEndEmptyRound(cycles, cycle, members),
  };
}

function openEarlyAction(cycle: Cycle, responded: string, { backend }: Context): LineAction {
  return {
    label: 'Abrir a votação agora',
    confirm: {
      title: 'Abrir a votação sem esperar todos?',
      body: `${responded} Quem não respondeu fica sem indicar, mas ainda vota.`,
    },
    run: () => openVoting(backend.flow, cycle),
  };
}

function letGoDetail(cycle: Cycle): string {
  const waiting = cycle.letGo.length === 1 ? '1 pessoa' : `${String(cycle.letGo.length)} pessoas`;
  return `Esperando ${waiting} indicar de novo; a votação só abre depois disso (ou em até 3 dias).`;
}

function nominatingAction(cycle: Cycle, responded: string, context: Context): LineAction | null {
  if (isEmptyRoundOver(cycle, context.members)) return endEmptyAction(cycle, context);
  if (cycle.nominationIds.length === 0 || !isLetGoSettled(cycle)) return null;
  return openEarlyAction(cycle, responded, context);
}

function waitingDetail(cycle: Cycle, { cycles, members }: Context): string {
  if (cycle.nominationIds.length > 0) return 'A votação abre quando todos responderem.';
  if (isEmptyRoundOver(cycle, members) && !canEndEmptyRound(cycles, cycle, members)) {
    return 'Ninguém indicou. A rodada só pode ser encerrada depois que a leitura atual terminar.';
  }
  return 'Ninguém indicou ainda.';
}

function nominatingView(cycle: Cycle, context: Context): LineView {
  if (cycle.review !== null) return reviewView(cycle, cycle.review, context);
  const responded = peopleOutOf(cycle.responses, context.members, RESPONDED);
  const status = isLetGoSettled(cycle) ? waitingDetail(cycle, context) : letGoDetail(cycle);
  return {
    headline: `Rodada ${String(cycle.number)}: indicações abertas`,
    detail: `${responded} ${status}`,
    action: nominatingAction(cycle, responded, context),
  };
}

function votingView(cycle: Cycle, { backend, members }: Context): LineView {
  const voted = peopleOutOf(cycle.ballots, members, VOTED);
  return {
    headline: `Rodada ${String(cycle.number)}: votação aberta`,
    detail: `${voted} O resultado sai quando todos votarem.`,
    action: {
      label: 'Encerrar a votação agora',
      confirm: {
        title: 'Encerrar a votação sem esperar todos?',
        body: `${voted} O resultado sai com os votos que já chegaram.`,
      },
      run: () => backend.flow.closeVoting(cycle.id),
    },
  };
}

/** The next reading is chosen: it waits for the book being read, or is about to start. */
function chosenView(cycle: Cycle, reading: Cycle | null, { backend }: Context): LineView {
  return {
    headline: `Próxima leitura: ${titleOf(cycle)}`,
    detail: reading
      ? 'Já escolhida. Começa quando a leitura atual terminar.'
      : 'Já escolhida. Começa em instantes.',
    action: reading
      ? null
      : {
          label: 'Começar agora',
          confirm: null,
          run: () => backend.flow.startReading(cycle.id),
        },
  };
}

/**
 * A book is being read and no round was opened for what comes after it: by
 * default it opens when the book ends, and the organizer may open it now.
 */
function closedView(reading: Cycle, { backend, cycles }: Context): LineView {
  const number = String(nextCycleNumber(cycles));
  const plan = planOf(reading);
  const opens = plan
    ? `As indicações abrem sozinhas ${formatNoon(plan.nominationsOpen)}, ou antes, quando todos terminarem a leitura.`
    : 'As indicações abrem quando todos terminarem a leitura (sem o número de páginas, não há data).';
  const closes = formatNoon(deadlineForNextRound(cycles));
  return {
    headline: `Rodada ${number}: indicações fechadas`,
    detail: `${opens} Se preferir, libere agora.`,
    action: {
      label: 'Liberar indicações',
      confirm: {
        title: 'Liberar as indicações agora?',
        body:
          `A rodada ${number} abre enquanto o clube ainda lê ${titleOf(reading)}. ` +
          `As indicações fecham ${closes}, e a votação um dia depois. O livro escolhido substitui o atual.`,
      },
      run: () => openNominations(backend.admin, cycles),
    },
  };
}

function viewOf(round: Round, context: Context): LineView {
  const { backend, cycles } = context;
  switch (round.kind) {
    case 'idle':
      return {
        headline: 'Nenhuma rodada em andamento',
        detail: 'Abra as indicações para começar. Depois disso, o clube anda sozinho.',
        action: {
          label: 'Abrir indicações',
          confirm: null,
          run: () => openNominations(backend.admin, cycles),
        },
      };
    case 'nominating':
      return nominatingView(round.cycle, context);
    case 'voting':
      return votingView(round.cycle, context);
    case 'tallying':
      return {
        headline: `Rodada ${String(round.cycle.number)}: apurando`,
        detail: 'O resultado sai em instantes.',
        action: {
          label: 'Apurar agora',
          confirm: null,
          run: () => advance(backend, { kind: 'declare', cycle: round.cycle }, cycles),
        },
      };
    case 'chosen':
      return chosenView(round.cycle, round.reading, context);
    case 'closed':
      return closedView(round.reading, context);
  }
}

/**
 * The choice of the next reading in one line, and the one thing the
 * organizer can do about it. The book being read has its own line
 * (`ReadingPanel`): the two move side by side.
 */
export function RoundPanel() {
  const backend = useBackend();
  const cycles = useCycles();
  const members = useMemberCount();
  const headingId = useId();

  return (
    <section className={styles.panel} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.label}>
        Rodada
      </h2>
      {cycles.status === 'ready' ? (
        <ActionLine
          view={viewOf(roundOf(cycles.value), { backend, cycles: cycles.value, members })}
        />
      ) : (
        <Loading />
      )}
    </section>
  );
}
