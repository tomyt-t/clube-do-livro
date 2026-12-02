import { useId, useState } from 'react';

import { useBackend } from '@/app/services';
import type { AfterReading } from '@/domain/cycle';
import { FIRST_GATED_ROUND } from '@/domain/schedule';
import type { Cycle } from '@/domain/types';
import { useMember } from '@/features/auth/session';
import {
  useHasFinished,
  useMemberCount,
  useMemberProfiles,
  useReaders,
} from '@/features/club/use-club';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { describeError } from '@/ui/describe-error';
import { FINISHED, peopleOutOf } from '@/ui/format';
import { CheckIcon } from '@/ui/icons';
import { Notice } from '@/ui/Notice';

import styles from './FinishedReading.module.css';

/** What everyone finishing leads to, said before the member marks it. */
const WHEN_ALL_FINISH: Record<AfterReading['kind'], string> = {
  'opens-round': 'Quando todos terminarem, as indicações da próxima leitura abrem.',
  'starts-reading': 'Quando todos terminarem, a próxima leitura começa.',
  'round-goes-on': 'A próxima leitura já está sendo escolhida.',
};

/** "Ana, Bruno e Caio". */
function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} e ${names.at(-1) ?? ''}`;
}

/** Who finished the book, by name: the club sees it, since it decides who nominates and votes. */
function Readers({ cycle }: { cycle: Cycle }) {
  const readers = useReaders(cycle.id);
  const members = useMemberProfiles();
  if (readers.status !== 'ready' || members.status !== 'ready' || readers.value.length === 0) {
    return null;
  }
  const names = readers.value
    .map((uid) => members.value.find((member) => member.uid === uid)?.name ?? 'Alguém do clube')
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return <p className={styles.readers}>Já terminaram: {listNames(names)}.</p>;
}

interface FinishedReadingProps {
  cycle: Cycle;
  after: AfterReading;
}

function useMark(cycle: Cycle) {
  const { club } = useBackend();
  const { user } = useMember();
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({
    busy: false,
    error: null,
  });
  const mark = async () => {
    setState({ busy: true, error: null });
    try {
      await club.markFinished({ cycleId: cycle.id, uid: user.uid });
      setState({ busy: false, error: null });
      return true;
    } catch (error) {
      setState({ busy: false, error: describeError(error) });
      return false;
    }
  };
  return { ...state, mark };
}

/**
 * "Terminei o livro", right under the book: marked once the last page is
 * read, and final. From the gated round on, only who marked it nominates
 * and votes in the round after the book.
 */
export function FinishedReading({ cycle, after }: FinishedReadingProps) {
  const { user } = useMember();
  const finished = useHasFinished(cycle.id, user.uid);
  const members = useMemberCount();
  const headingId = useId();
  const [asking, setAsking] = useState(false);
  const sending = useMark(cycle);

  if (finished.status !== 'ready') return null;
  const count = peopleOutOf(cycle.finishedReaders, members, FINISHED);
  const gates = cycle.number + 1 >= FIRST_GATED_ROUND;

  return (
    <section className={styles.finished} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.heading}>
        {finished.value ? 'Você terminou o livro' : 'Terminou o livro?'}
      </h2>
      {!finished.value && (
        <p className={styles.explain}>
          Marque só quando tiver lido até a última página.
          {gates && ' Só quem terminou indica e vota na próxima rodada.'}
        </p>
      )}
      <div className={styles.row}>
        {finished.value ? (
          <p className={styles.done}>
            <CheckIcon width={18} height={18} />
            Marcado.
          </p>
        ) : (
          <Button
            onClick={() => {
              setAsking(true);
            }}
          >
            Terminei o livro
          </Button>
        )}
        <p className={styles.count}>{count}</p>
      </div>
      <Readers cycle={cycle} />
      <ConfirmDialog
        open={asking}
        title="Terminou o livro?"
        confirmLabel="Terminei o livro"
        busy={sending.busy}
        onConfirm={() => {
          void sending.mark().then((marked) => {
            if (marked) setAsking(false);
          });
        }}
        onCancel={() => {
          setAsking(false);
        }}
      >
        <p>
          Marque só se leu até a última página. {WHEN_ALL_FINISH[after.kind]} Não dá para desmarcar.
        </p>
        {sending.error && <Notice tone="error">{sending.error}</Notice>}
      </ConfirmDialog>
    </section>
  );
}
