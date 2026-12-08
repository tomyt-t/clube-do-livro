import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  MEETING_HOURS,
  type AvailabilitySlot,
  type MemberAvailability,
} from '@/domain/availability';
import { clubDay } from '@/domain/schedule';
import type { CycleId } from '@/domain/types';
import type { DemoBackend } from '@/services/demo';
import { emptyClub, firstValue, soloRound } from '@/test/backend';
import { makeBook } from '@/test/factories';
import { renderAsMember } from '@/test/render';

import { MeetingsPage } from './MeetingsPage';

/** A moment in Brasília time (UTC−3). */
const brt = (iso: string) => new Date(`${iso}-03:00`);

const WEDNESDAY = clubDay(brt('2026-12-16T12:00:00'));

beforeEach(() => {
  // jsdom lays nothing out; the editor scrolls itself into view.
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Torto Arado, 98 pages, chosen on Monday 7 Dec: due Wednesday 16, the meeting on Sunday 20. */
async function reading(pages: number | null = 98) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(brt('2026-12-07T15:00:00'));
  const backend = emptyClub();
  const cycleId = await soloRound(
    backend,
    makeBook({ title: 'Torto Arado, Itamar Vieira Junior', pages }),
  );
  return { backend, cycleId };
}

async function markAs(backend: DemoBackend, cycleId: CycleId, uid: string, slot: AvailabilitySlot) {
  backend.auth.signInAs(uid);
  await backend.club.saveAvailability({ cycleId, uid, slots: [slot] });
  backend.auth.signInAs('marina');
}

function savedFor(backend: DemoBackend, cycleId: CycleId, uid: string) {
  return firstValue<MemberAvailability[]>((s) => backend.club.watchAvailability(cycleId, s)).then(
    (everyone) => everyone.find((member) => member.uid === uid)?.slots ?? [],
  );
}

const evening = (mode: AvailabilitySlot['mode'] = 'presencial'): AvailabilitySlot => ({
  day: WEDNESDAY,
  start: 19 * 60,
  end: 21 * 60,
  mode,
});

describe('MeetingsPage', () => {
  it('has nothing to mark without a book being read', async () => {
    renderAsMember(<MeetingsPage />, 'rafa', { backend: emptyClub() });
    expect(
      await screen.findByRole('heading', { name: 'Nenhuma leitura em andamento' }),
    ).toBeInTheDocument();
  });

  it('waits for the page count, which is given on Lendo', async () => {
    const { backend } = await reading(null);
    renderAsMember(<MeetingsPage />, 'rafa', { backend });
    expect(
      await screen.findByRole('heading', { name: 'A reunião espera o número de páginas' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para Lendo' })).toHaveAttribute('href', '/');
  });

  it('shows the days from the last pages to the meeting', async () => {
    const { backend } = await reading();
    renderAsMember(<MeetingsPage />, 'rafa', { backend });
    expect(await screen.findByRole('heading', { name: 'Torto Arado' })).toBeInTheDocument();
    expect(
      screen.getByText(
        /^Marque quando você pode de quarta, 16 de dez\., .+ a domingo, 20 de dez\./,
      ),
    ).toBeInTheDocument();
    // The times load after the reading.
    expect(await screen.findByText('Você ainda não marcou nenhum horário.')).toBeInTheDocument();
  });

  it('adds a time from the list, takes typed times and how, and saves it', async () => {
    const { backend, cycleId } = await reading();
    const { user } = renderAsMember(<MeetingsPage />, 'rafa', { backend });
    await user.click(await screen.findByRole('button', { name: 'Adicionar horário' }));

    // The first free evening, open for exact times.
    const editor = screen.getByRole('dialog', { name: 'quarta, 16 de dez.' });
    const from = within(editor).getByLabelText('Das');
    const to = within(editor).getByLabelText('Até');
    expect(from).toHaveValue('19:00');
    expect(to).toHaveValue('21:00');

    await user.clear(from);
    await user.type(from, '1930{Enter}');
    await user.clear(to);
    await user.type(to, '22h');
    await user.click(within(editor).getByRole('button', { name: 'Online' }));
    expect(within(editor).getByRole('button', { name: 'Online' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(within(editor).getByRole('button', { name: 'Pronto' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Online, quarta, 16 de dez., 19:30 às 22:00' }),
    ).toBeInTheDocument();
    await waitFor(async () => {
      expect(await savedFor(backend, cycleId, 'rafa')).toEqual([
        { day: WEDNESDAY, start: 19 * 60 + 30, end: 22 * 60, mode: 'online' },
      ]);
    });
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
  });

  it('says what is wrong with a typed time and keeps the slot as it was', async () => {
    const { backend } = await reading();
    const { user } = renderAsMember(<MeetingsPage />, 'rafa', { backend });
    await user.click(await screen.findByRole('button', { name: 'Adicionar horário' }));
    const editor = screen.getByRole('dialog');

    const to = within(editor).getByLabelText('Até');
    await user.clear(to);
    await user.type(to, '18:00{Enter}');
    expect(within(editor).getByText('Termine depois das 19:00.')).toBeInTheDocument();
    expect(to).toHaveAttribute('aria-invalid', 'true');

    await user.clear(to);
    await user.type(to, '23h{Enter}');
    expect(within(editor).getByText('Termine até as 22:00.')).toBeInTheDocument();

    const from = within(editor).getByLabelText('Das');
    await user.clear(from);
    await user.type(from, '7h{Enter}');
    expect(within(editor).getByText('Comece a partir das 08:00.')).toBeInTheDocument();

    await user.clear(to);
    await user.type(to, 'noite{Enter}');
    expect(within(editor).getByText('Use horas e minutos, como 19:30.')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Presencial, quarta, 16 de dez., 19:00 às 21:00' }),
    ).toBeInTheDocument();
  });

  it('moves a slot with the arrow keys and removes it with Delete', async () => {
    const { backend, cycleId } = await reading();
    await markAs(backend, cycleId, 'rafa', evening());
    const { user } = renderAsMember(<MeetingsPage />, 'rafa', { backend });

    const slot = await screen.findByRole('button', {
      name: 'Presencial, quarta, 16 de dez., 19:00 às 21:00',
    });
    slot.focus();
    await user.keyboard('{ArrowDown}');
    expect(
      screen.getByRole('button', { name: 'Presencial, quarta, 16 de dez., 19:15 às 21:15' }),
    ).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(
      screen.getByRole('button', { name: 'Presencial, quinta, 17 de dez., 19:15 às 21:15' }),
    ).toHaveFocus();

    await user.keyboard('{Delete}');
    expect(screen.getByText('Horário removido.')).toBeInTheDocument();
    expect(screen.getByText('Você ainda não marcou nenhum horário.')).toBeInTheDocument();
  });

  it('opens a slot from the list, and removes it in its editor', async () => {
    const { backend, cycleId } = await reading();
    await markAs(backend, cycleId, 'rafa', evening('online'));
    const { user } = renderAsMember(<MeetingsPage />, 'rafa', { backend });

    const own = await screen.findByRole('region', { name: 'Seus horários' });
    await user.click(within(own).getByRole('button', { name: /19:00 às 21:00/ }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(async () => {
      expect(await savedFor(backend, cycleId, 'rafa')).toEqual([]);
    });
  });

  it('shows who else can, and where most people can', async () => {
    const { backend, cycleId } = await reading();
    await markAs(backend, cycleId, 'julia', evening());
    await markAs(backend, cycleId, 'teo', { ...evening('online'), end: 22 * 60 });
    const { user } = renderAsMember(<MeetingsPage />, 'rafa', { backend });

    const best = await screen.findByRole('region', { name: 'Onde mais gente pode' });
    expect(within(best).getByText('quarta, 16 de dez., 19:00 às 21:00')).toBeInTheDocument();
    expect(within(best).getByText('1 presencial · 1 online')).toBeInTheDocument();
    // Names and the club's size come on their own, after the times.
    expect(await within(best).findByText('2 pessoas: Júlia e Téo')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('Marcaram').nextElementSibling).toHaveTextContent('2 de 6');
    });

    await user.click(screen.getByRole('button', { name: 'Adicionar horário' }));
    const company = within(screen.getByRole('dialog'));
    expect(company.getByText('Júlia')).toBeInTheDocument();
    expect(company.getByText('Téo')).toBeInTheDocument();
  });

  it('marks new slots the way chosen above the week', async () => {
    const { backend } = await reading();
    const { user } = renderAsMember(<MeetingsPage />, 'rafa', { backend });
    const brush = await screen.findByRole('group', { name: 'Marcar como' });
    await user.click(within(brush).getByRole('button', { name: 'Online' }));
    await user.click(screen.getByRole('button', { name: 'Adicionar horário' }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Online, quarta, 16 de dez., 19:00 às 21:00' }),
    ).toHaveFocus();
  });

  describe('with a mouse', () => {
    /**
     * Lays the week out: each day 100px wide, one pixel a minute, so that
     * `clientY` is the minute after midnight; a column starts at 8:00.
     */
    function layOut() {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
      ) {
        const day = this.dataset.day;
        if (day === undefined) return new DOMRect(0, 0, 0, 0);
        const { start, end } = MEETING_HOURS;
        return new DOMRect((Number(day) - WEDNESDAY) * 100, start, 100, end - start);
      });
    }

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('draws a slot by dragging on an empty spot', async () => {
      const { backend, cycleId } = await reading();
      const { user } = renderAsMember(<MeetingsPage />, 'rafa', { backend });
      await screen.findByRole('region', { name: 'Seus horários' });
      layOut();
      const wednesday = document.querySelector(`[data-day="${String(WEDNESDAY)}"]`);
      if (!wednesday) throw new Error('No column for Wednesday.');

      await user.pointer([
        { keys: '[MouseLeft>]', target: wednesday, coords: { clientX: 50, clientY: 9 * 60 } },
        { target: wednesday, coords: { clientX: 50, clientY: 10 * 60 } },
        { target: wednesday, coords: { clientX: 50, clientY: 10 * 60 + 30 } },
        { keys: '[/MouseLeft]', target: wednesday },
      ]);

      expect(
        screen.getByRole('button', { name: 'Presencial, quarta, 16 de dez., 09:00 às 10:45' }),
      ).toBeInTheDocument();
      await waitFor(async () => {
        expect(await savedFor(backend, cycleId, 'rafa')).toEqual([
          { day: WEDNESDAY, start: 9 * 60, end: 10 * 60 + 45, mode: 'presencial' },
        ]);
      });
    });

    it('opens an hour on a click, and moves a slot to another day by dragging it', async () => {
      const { backend } = await reading();
      const { user } = renderAsMember(<MeetingsPage />, 'rafa', { backend });
      await screen.findByRole('region', { name: 'Seus horários' });
      layOut();
      const wednesday = document.querySelector(`[data-day="${String(WEDNESDAY)}"]`);
      if (!wednesday) throw new Error('No column for Wednesday.');

      await user.pointer({
        keys: '[MouseLeft]',
        target: wednesday,
        coords: { clientX: 50, clientY: 20 * 60 + 10 },
      });
      expect(screen.getByRole('dialog', { name: 'quarta, 16 de dez.' })).toBeInTheDocument();
      await user.keyboard('{Escape}');

      const slot = screen.getByRole('button', {
        name: 'Presencial, quarta, 16 de dez., 20:00 às 21:00',
      });
      await user.pointer([
        { keys: '[MouseLeft>]', target: slot, coords: { clientX: 50, clientY: 20 * 60 + 30 } },
        { target: slot, coords: { clientX: 150, clientY: 21 * 60 + 30 } },
        { keys: '[/MouseLeft]', target: slot },
      ]);
      expect(
        screen.getByRole('button', { name: 'Presencial, quinta, 17 de dez., 21:00 às 22:00' }),
      ).toBeInTheDocument();
    });
  });
});
