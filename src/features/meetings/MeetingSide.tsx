import { useId } from 'react';

import type { Overlap } from '@/domain/availability';
import type { ReadingPlan } from '@/domain/schedule';
import type { MemberId } from '@/domain/types';
import { countOf, formatDay, joinNames } from '@/ui/format';

import { dayName, modesOf, spanOf } from './labels';
import styles from './Meetings.module.css';

interface MeetingFactsProps {
  plan: ReadingPlan;
  /** How many have marked any time. */
  marked: number;
  /** How many members there are; zero while unknown. */
  total: number;
}

/** When the reading ends, when it meets, and how many have said when they can. */
export function MeetingFacts({ plan, marked, total }: MeetingFactsProps) {
  return (
    <dl className={styles.facts}>
      <div>
        <dt>Últimas páginas</dt>
        <dd>{formatDay(plan.due)}</dd>
      </div>
      <div>
        <dt>Reunião</dt>
        <dd>{formatDay(plan.meeting)}</dd>
      </div>
      <div>
        <dt>Marcaram</dt>
        <dd>{total > 0 ? `${String(marked)} de ${String(total)}` : marked}</dd>
      </div>
    </dl>
  );
}

interface BestTimeProps {
  overlap: Overlap;
  nameOf: (uid: MemberId) => string;
}

function BestTime({ overlap, nameOf }: BestTimeProps) {
  const { people } = overlap;
  return (
    <li className={styles.bestTime}>
      <p className={styles.bestWhen}>
        {dayName(overlap.day)}, {spanOf(overlap)}
      </p>
      <p className={styles.bestWho}>
        {countOf(people.length, 'pessoa', 'pessoas')}:{' '}
        {joinNames(people.map(({ uid }) => nameOf(uid)))}
      </p>
      <p className={styles.bestHow}>{modesOf(people)}</p>
    </li>
  );
}

interface BestTimesProps {
  best: readonly Overlap[];
  nameOf: (uid: MemberId) => string;
}

/** Where to look first: the stretches of an hour or more that most people can make. */
export function BestTimes({ best, nameOf }: BestTimesProps) {
  const titleId = useId();
  return (
    <section className={styles.best} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.label}>
        Onde mais gente pode
      </h2>
      {best.length === 0 ? (
        <p className={styles.quiet}>
          Quando duas pessoas marcarem uma hora em comum, o horário aparece aqui.
        </p>
      ) : (
        <ol className={styles.bestList}>
          {best.map((overlap) => (
            <BestTime
              key={`${String(overlap.day)}-${String(overlap.start)}`}
              overlap={overlap}
              nameOf={nameOf}
            />
          ))}
        </ol>
      )}
    </section>
  );
}
