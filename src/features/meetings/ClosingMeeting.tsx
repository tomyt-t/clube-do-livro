import { useCallback, useId, useMemo, useState } from 'react';

import { splitTitle } from '@/domain/book';
import {
  bestTimes,
  firstOpenMinute,
  MEETING_HOURS,
  meetingDays,
  type AvailabilitySlot,
  type MeetingMode,
  type MemberAvailability,
} from '@/domain/availability';
import { clubDay, type ReadingPlan } from '@/domain/schedule';
import type { Cycle, MemberId, Winner } from '@/domain/types';
import { useMember } from '@/features/auth/session';
import { useMemberCount, useMemberProfiles } from '@/features/club/use-club';
import { describeError } from '@/ui/describe-error';
import { Notice } from '@/ui/Notice';
import { PageSide } from '@/ui/Page';
import { Loading } from '@/ui/Spinner';
import { useNow } from '@/ui/use-now';

import { AvailabilityWeek } from './AvailabilityWeek';
import { suggestedSlot, withSlot } from './calendar-edit';
import { windowOf } from './labels';
import { BestTimes, MeetingFacts } from './MeetingSide';
import styles from './Meetings.module.css';
import { Legend, OwnSlots, SaveStatus } from './MeetingTools';
import { ModeSwitch } from './ModeSwitch';
import { useAvailability, useOwnSlots } from './use-availability';

const NO_SLOTS: AvailabilitySlot[] = [];
/** The clock moves the line of now and closes the past this often. */
const CLOCK_MS = 30_000;

/** Members' names by uid; "Alguém" for one not loaded (yet). */
function useNames(): (uid: MemberId) => string {
  const profiles = useMemberProfiles();
  const names = useMemo(
    () => new Map(profiles.status === 'ready' ? profiles.value.map((p) => [p.uid, p.name]) : []),
    [profiles],
  );
  return useCallback((uid: MemberId) => names.get(uid) ?? 'Alguém', [names]);
}

/** The member's own times and everyone else's who marked any. */
function useSides(everyone: readonly MemberAvailability[], uid: MemberId) {
  const saved = useMemo(
    () => everyone.find((member) => member.uid === uid)?.slots ?? NO_SLOTS,
    [everyone, uid],
  );
  const others = useMemo(
    () => everyone.filter((member) => member.uid !== uid && member.slots.length > 0),
    [everyone, uid],
  );
  return { saved, others };
}

interface PlannerProps {
  cycle: Cycle;
  plan: ReadingPlan;
  everyone: readonly MemberAvailability[];
}

/** The week to mark, how to mark it, and where most people can. */
function MeetingPlanner({ cycle, plan, everyone }: PlannerProps) {
  const { user } = useMember();
  const now = useNow(CLOCK_MS);
  const nameOf = useNames();
  const total = useMemberCount();
  const days = useMemo(() => meetingDays(plan), [plan]);
  const { saved, others } = useSides(everyone, user.uid);
  const own = useOwnSlots(cycle.id, user.uid, saved);
  const [mode, setMode] = useState<MeetingMode>('presencial');
  const [selected, setSelected] = useState<number | null>(null);

  const withMe = [{ uid: user.uid, slots: own.slots }, ...others];
  const change = (slots: AvailabilitySlot[], open: number | null) => {
    own.change(slots);
    setSelected(open);
  };
  const next = suggestedSlot(days, own.slots, mode, (day) => firstOpenMinute(day, now));
  const add = () => {
    if (!next) return;
    const result = withSlot(own.slots, null, next);
    change(result.slots, result.at);
  };
  const over = days.every((day) => firstOpenMinute(day, now) >= MEETING_HOURS.end);

  return (
    <>
      <PageSide>
        <MeetingFacts
          plan={plan}
          marked={withMe.filter(({ slots }) => slots.length > 0).length}
          total={total}
        />
      </PageSide>
      <div className={styles.toolbar}>
        <ModeSwitch legend="Marcar como" mode={mode} onChange={setMode} className={styles.brush} />
        <SaveStatus state={own.state} onRetry={own.retry} />
      </div>
      <p className={styles.hint}>
        <span className={styles.mouseHint}>
          Arraste num espaço vazio para marcar; clique num horário para digitar as horas.
        </span>
        <span className={styles.touchHint}>
          Toque para marcar uma hora; segure e arraste para mudar.
        </span>
      </p>
      {over && <Notice>Os dias para marcar já passaram.</Notice>}
      <AvailabilityWeek
        days={days}
        meetingDay={clubDay(plan.meeting)}
        slots={own.slots}
        others={others}
        othersCount={Math.max(total - 1, others.length)}
        nameOf={nameOf}
        mode={mode}
        now={now}
        selected={selected}
        onSelect={setSelected}
        onChange={change}
      />
      <Legend />
      <OwnSlots slots={own.slots} canAdd={next !== null} onAdd={add} onOpen={setSelected} />
      <PageSide>
        <BestTimes
          best={bestTimes(days, withMe)}
          nameOf={(uid) => (uid === user.uid ? 'você' : nameOf(uid))}
        />
      </PageSide>
    </>
  );
}

interface ClosingMeetingProps {
  cycle: Cycle;
  winner: Winner;
  plan: ReadingPlan;
}

/**
 * The meeting that closes the book being read: everyone marks when they
 * can, in person or online, from the day the last pages are due to the
 * Sunday the calendar puts it on. Nothing is decided here yet.
 */
export function ClosingMeeting({ cycle, winner, plan }: ClosingMeetingProps) {
  const titleId = useId();
  const availability = useAvailability(cycle.id);
  const days = useMemo(() => meetingDays(plan), [plan]);
  return (
    <section className={styles.meeting} aria-labelledby={titleId}>
      <p className={styles.label}>Reunião de fechamento</p>
      <h2 id={titleId} className={styles.headline}>
        {splitTitle(winner.book.title).title}
      </h2>
      <p className={styles.detail}>{windowOf(days)} Todos veem os horários de todos.</p>
      {availability.status === 'loading' && <Loading />}
      {availability.status === 'error' && (
        <Notice tone="error" title="Não foi possível abrir os horários">
          {describeError(availability.error)}
        </Notice>
      )}
      {availability.status === 'ready' && (
        <MeetingPlanner cycle={cycle} plan={plan} everyone={availability.value} />
      )}
    </section>
  );
}
