import { useId, type ReactNode } from 'react';

import { PATHS } from '@/app/paths';
import { splitTitle } from '@/domain/book';
import type { Cycle } from '@/domain/types';
import { useMember } from '@/features/auth/session';
import {
  useHasVoted,
  useMayTakePart,
  useMemberCount,
  useOwnAnswer,
} from '@/features/club/use-club';
import { LinkButton } from '@/ui/Button';
import { cx } from '@/ui/cx';
import { peopleOutOf, RESPONDED, timeToAct, VOTED } from '@/ui/format';
import { useNow } from '@/ui/use-now';

import { nextReadingOf, type NextReading } from './next-reading';
import styles from './NextReadingSection.module.css';

interface LineProps {
  headline: string;
  details?: (string | null)[];
  action?: ReactNode;
}

function Line({ headline, details = [], action }: LineProps) {
  const detail = details.filter(Boolean).join(' ');
  return (
    <div className={styles.line}>
      <div>
        <p className={styles.headline}>{headline}</p>
        {detail && <p className={styles.detail}>{detail}</p>}
      </div>
      {action}
    </div>
  );
}

function ElectionLink({ done, label }: { done: boolean; label: string }) {
  return (
    <LinkButton to={PATHS.election} variant={done ? 'secondary' : 'primary'} compact>
      {done ? 'Acompanhar' : label}
    </LinkButton>
  );
}

/** The round's line for a member who has not finished the book before it. */
function Locked({ headline, action }: { headline: string; action: string }) {
  return (
    <Line
      headline={headline}
      details={[
        `Você precisa terminar o livro para ${action}. Marque “Terminei o livro” logo abaixo dele.`,
      ]}
    />
  );
}

function Nominating({ cycle, closed }: { cycle: Cycle; closed: boolean }) {
  const { user } = useMember();
  const answer = useOwnAnswer(cycle.id, user.uid);
  const members = useMemberCount();
  const mayTakePart = useMayTakePart(cycle, user.uid);
  const now = useNow();
  if (closed) {
    return <Line headline="Indicações encerradas" details={['A votação abre em breve.']} />;
  }
  if (cycle.review !== null) {
    return (
      <Line
        headline="Conferindo as indicações"
        details={['Todos responderam. A votação abre depois da conferência.']}
        action={<ElectionLink done label="Acompanhar" />}
      />
    );
  }

  const answered = answer.status === 'ready' && answer.value !== null;
  if (!answered && mayTakePart === false) {
    return <Locked headline="Indicações abertas" action="indicar" />;
  }
  const responses = peopleOutOf(cycle.responses, members, RESPONDED);
  const left = answered ? null : timeToAct(cycle.nominationDeadline, 'indicar', now);
  return (
    <Line
      headline="Indicações abertas"
      details={[left, responses, answered ? 'Você já respondeu.' : null]}
      action={answer.status === 'ready' && <ElectionLink done={answered} label="Indicar" />}
    />
  );
}

function Voting({ cycle, closed }: { cycle: Cycle; closed: boolean }) {
  const { user } = useMember();
  const voted = useHasVoted(cycle.id, user.uid);
  const members = useMemberCount();
  const mayTakePart = useMayTakePart(cycle, user.uid);
  const now = useNow();
  if (closed) {
    return <Line headline="Votação encerrada" details={['O resultado sai em breve.']} />;
  }

  const done = voted.status === 'ready' && voted.value;
  if (!done && mayTakePart === false) return <Locked headline="Votação aberta" action="votar" />;
  const ballots = peopleOutOf(cycle.ballots, members, VOTED);
  const left = done ? null : timeToAct(cycle.votingDeadline, 'votar', now);
  return (
    <Line
      headline="Votação aberta"
      details={[left, ballots, done ? 'Você já votou.' : null]}
      action={voted.status === 'ready' && <ElectionLink done={done} label="Votar" />}
    />
  );
}

function NextReadingLine({ next }: { next: NextReading }) {
  switch (next.kind) {
    case 'queued':
      return (
        <Line
          headline={splitTitle(next.book.title).title}
          details={['Já escolhida. Começa quando a leitura atual terminar.']}
        />
      );
    case 'nominating':
      return <Nominating cycle={next.cycle} closed={next.closed} />;
    case 'voting':
      return <Voting cycle={next.cycle} closed={next.closed} />;
    case 'tallying':
      return <Line headline="Apurando os votos" details={['O resultado sai em breve.']} />;
    case 'none':
      return (
        <Line
          headline="Nenhuma votação aberta"
          details={[
            'As indicações abrem no sábado antes da reunião, ao meio-dia, ou antes, quando todos terminarem a leitura ou quem organiza liberar.',
          ]}
        />
      );
  }
}

interface NextReadingSectionProps {
  cycles: readonly Cycle[];
  /** Leads the page: a round runs while the book is still being read. */
  lead?: boolean;
}

export function NextReadingSection({ cycles, lead = false }: NextReadingSectionProps) {
  const headingId = useId();
  return (
    <section className={cx(styles.next, lead && styles.lead)} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.label}>
        Próxima leitura
      </h2>
      <NextReadingLine next={nextReadingOf(cycles)} />
    </section>
  );
}
