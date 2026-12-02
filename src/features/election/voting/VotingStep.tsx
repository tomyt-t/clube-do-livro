import type { Watched } from '@/app/use-watch';
import { byTitle } from '@/domain/book';
import { isPastDeadline } from '@/domain/cycle';
import type { Cycle, Nomination, NominationId } from '@/domain/types';
import { ballotSeat } from '@/domain/review';
import { ownNominationOf } from '@/domain/voting';
import { useMember } from '@/features/auth/session';
import {
  useHasVoted,
  useMayTakePart,
  useNominations,
  useOwnAnswer,
} from '@/features/club/use-club';
import { describeError } from '@/ui/describe-error';
import { timeToAct } from '@/ui/format';
import { Notice } from '@/ui/Notice';
import { PageSide } from '@/ui/Page';
import { Loading } from '@/ui/Spinner';
import { useNow } from '@/ui/use-now';

import { NominationList } from '../nomination/NominationList';

import { Ballot } from './Ballot';
import styles from './Ballot.module.css';

interface VotingData {
  voted: boolean;
  /** The readings on the ballot, alphabetically. */
  options: Nomination[];
  own: NominationId | null;
  /** The member's nomination was merged: it already counts as their first choice. */
  merged: boolean;
}

/** Everything the voting step needs, as one value: loading, failed or ready. */
function useVotingData(cycle: Cycle, uid: string): Watched<VotingData> {
  const voted = useHasVoted(cycle.id, uid);
  const answer = useOwnAnswer(cycle.id, uid);
  const nominations = useNominations(cycle.id);

  const failed = [voted, answer, nominations].find((item) => item.status === 'error');
  if (failed?.status === 'error') return failed;
  if (voted.status !== 'ready' || answer.status !== 'ready' || nominations.status !== 'ready') {
    return { status: 'loading' };
  }
  const options = nominations.value.filter((nomination) => cycle.options.includes(nomination.id));
  return {
    status: 'ready',
    value: {
      voted: voted.value,
      options: byTitle(options),
      ...ballotSeat(ownNominationOf(answer.value), cycle.merged),
    },
  };
}

function Waiting({ title, children }: { title: string; children: string }) {
  return (
    <div className={styles.waiting}>
      <p className={styles.waitingTitle}>{title}</p>
      <p>{children}</p>
    </div>
  );
}

/** The ballot, with how long the vote stays open. */
function OpenBallot({ cycle, data, uid }: { cycle: Cycle; data: VotingData; uid: string }) {
  const now = useNow();
  const left = timeToAct(cycle.votingDeadline, 'votar', now);
  return (
    <>
      {left && <p className={styles.timeLeft}>{left}</p>}
      <Ballot cycle={cycle} options={data.options} own={data.own} merged={data.merged} uid={uid} />
    </>
  );
}

/** The vote is open, but only to who finished the book before the round. */
function LockedBallot({ data }: { data: VotingData }) {
  return (
    <div className={styles.done}>
      <PageSide>
        <Waiting title="Você precisa terminar o livro para votar.">
          Só quem terminou a leitura atual vota nesta rodada. Quando terminar, marque “Terminei o
          livro” na página Lendo.
        </Waiting>
      </PageSide>
      <NominationList nominations={data.options} own={data.own} title="Leituras na votação" />
    </div>
  );
}

export function VotingStep({ cycle }: { cycle: Cycle }) {
  const { user } = useMember();
  const data = useVotingData(cycle, user.uid);
  const mayTakePart = useMayTakePart(cycle, user.uid);
  const now = useNow();

  if (data.status === 'error') return <Notice tone="error">{describeError(data.error)}</Notice>;
  if (data.status === 'loading' || mayTakePart === null) return <Loading />;

  const { voted, options, own } = data.value;
  const open = cycle.status === 'voting' && !isPastDeadline(cycle.votingDeadline, now);
  if (open && !voted) {
    return mayTakePart ? (
      <OpenBallot cycle={cycle} data={data.value} uid={user.uid} />
    ) : (
      <LockedBallot data={data.value} />
    );
  }
  return (
    <div className={styles.done}>
      <PageSide>
        {voted ? (
          <Waiting title="Seu voto foi registrado.">
            Ele é anônimo: fica só a contagem, sem ligação com você. O resultado sai quando todos
            votarem.
          </Waiting>
        ) : (
          <Waiting title="A votação fechou.">O resultado sai em instantes.</Waiting>
        )}
      </PageSide>
      <NominationList nominations={options} own={own} title="Leituras na votação" />
    </div>
  );
}
