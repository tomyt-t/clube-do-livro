import type { ComponentType, SVGProps } from 'react';

import {
  formatClock,
  MEETING_HOURS,
  MEETING_MODES,
  momentOf,
  type AvailabilitySlot,
  type MeetingMode,
} from '@/domain/availability';
import { formatWeekday } from '@/ui/format';
import { PersonIcon, ScreenIcon } from '@/ui/icons';

/** How each way of meeting is named and drawn; `many` says it of several people. */
export const MODES: Record<
  MeetingMode,
  { label: string; many: string; Icon: ComponentType<SVGProps<SVGSVGElement>> }
> = {
  presencial: { label: 'Presencial', many: 'presenciais', Icon: PersonIcon },
  online: { label: 'Online', many: 'online', Icon: ScreenIcon },
};

const WEEKDAY = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });
const DAY_NUMBER = new Intl.DateTimeFormat('pt-BR', { day: 'numeric' });

/** A club day at noon: the same date on any device within twelve hours of Brasília. */
function dateOf(day: number): Date {
  return momentOf(day, 12 * 60);
}

/** "sáb." and "19", for the calendar's column heads. */
export function dayHead(day: number): { weekday: string; number: string } {
  const date = dateOf(day);
  return { weekday: WEEKDAY.format(date), number: DAY_NUMBER.format(date) };
}

/** "sábado, 19 de dez." */
export function dayName(day: number): string {
  return formatWeekday(dateOf(day));
}

/** "19:00 às 22:30" */
export function spanOf({ start, end }: Pick<AvailabilitySlot, 'start' | 'end'>): string {
  return `${formatClock(start)} às ${formatClock(end)}`;
}

/** "19:00–22:30", where room is short. */
export function shortSpanOf({ start, end }: Pick<AvailabilitySlot, 'start' | 'end'>): string {
  return `${formatClock(start)}–${formatClock(end)}`;
}

/** What a screen reader says for a slot: "Presencial, sábado, 19 de dez., 15:00 às 19:00". */
export function slotName(slot: AvailabilitySlot): string {
  return `${MODES[slot.mode].label}, ${dayName(slot.day)}, ${spanOf(slot)}`;
}

/** "3 presenciais · 1 online": how the people of a stretch can meet. */
export function modesOf(people: readonly { mode: MeetingMode }[]): string {
  return MEETING_MODES.map((mode) => ({
    mode,
    count: people.filter((person) => person.mode === mode).length,
  }))
    .filter(({ count }) => count > 0)
    .map(({ mode, count }) => {
      const { label, many } = MODES[mode];
      return `${String(count)} ${count === 1 ? label.toLowerCase() : many}`;
    })
    .join(' · ');
}

/** "8h", or "8h30" off the hour. */
function hourName(minute: number): string {
  const rest = minute % 60;
  return `${String(Math.floor(minute / 60))}h${rest ? String(rest).padStart(2, '0') : ''}`;
}

/** "das 8h às 22h": the meeting hours. */
const HOURS_NAME = `das ${hourName(MEETING_HOURS.start)} às ${hourName(MEETING_HOURS.end)}`;

/** What the week covers, said for the page: from the last pages to the meeting, in the meeting hours. */
export function windowOf(days: readonly number[]): string {
  const first = days[0] ?? 0;
  const last = days.at(-1) ?? first;
  if (first === last) {
    return `Marque quando você pode no dia da reunião, quando vencem as últimas páginas, ${HOURS_NAME}.`;
  }
  return `Marque quando você pode de ${dayName(first)}, quando vencem as últimas páginas, a ${dayName(last)}, o dia da reunião, sempre ${HOURS_NAME}.`;
}
