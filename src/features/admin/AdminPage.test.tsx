import { screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';

import type { ClubSettings } from '@/domain/types';
import { createDemoBackend, createDemoState, type DemoScenario } from '@/services/demo';
import { cycleOf, cyclesOf, emptyClub, firstValue } from '@/test/backend';
import { renderAsMember } from '@/test/render';

import { AdminPage } from './AdminPage';

function renderAdmin(scenario: DemoScenario = 'nominating', uid = 'marina') {
  const backend = createDemoBackend({ state: createDemoState(new Date(), scenario) });
  return { ...renderAsMember(<AdminPage />, uid, { backend }), backend };
}

async function confirm(user: ReturnType<typeof renderAdmin>['user'], title: string, label: string) {
  const dialog = screen.getByRole('dialog', { name: title });
  await user.click(within(dialog).getByRole('button', { name: label }));
}

const memberCount = async (backend: ReturnType<typeof createDemoBackend>) =>
  (await firstValue<ClubSettings>((s) => backend.club.watchSettings(s))).members;

describe('AdminPage, access', () => {
  it('sends members who do not organize back to the club', async () => {
    renderAsMember(
      <Routes>
        <Route path="/organizar" element={<AdminPage />} />
        <Route path="/" element={<p>Início do clube</p>} />
      </Routes>,
      'rafa',
      { route: '/organizar' },
    );
    expect(await screen.findByText('Início do clube')).toBeInTheDocument();
  });
});

describe('AdminPage, members', () => {
  it('lists the emails, marking the organizer and you', async () => {
    renderAdmin();

    expect(await screen.findByText('6 pessoas no clube')).toBeInTheDocument();
    const own = screen.getByText('marina@example.com').closest('li');
    expect(own).toHaveTextContent('organiza');
    expect(own).toHaveTextContent('você');
    expect(
      screen.queryByRole('button', { name: 'Remover marina@example.com' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remover rafa@example.com' })).toBeInTheDocument();
  });

  it('adds pasted emails and keeps "everyone" in step', async () => {
    const { user, backend } = renderAdmin();
    const field = await screen.findByLabelText('Adicionar emails');
    await user.type(field, 'Nova Pessoa <nova@example.com>, rafa@example.com');
    await user.click(screen.getByRole('button', { name: 'Adicionar' }));

    expect(await screen.findByText('1 email adicionado.')).toBeInTheDocument();
    expect(screen.getByText('nova@example.com')).toBeInTheDocument();
    expect(await screen.findByText('7 pessoas no clube')).toBeInTheDocument();
    await expect.poll(() => memberCount(backend)).toBe(7);
  });

  it('says what is wrong with a paste', async () => {
    const { user } = renderAdmin();
    const field = await screen.findByLabelText('Adicionar emails');

    await user.type(field, 'fulano@');
    await user.click(screen.getByRole('button', { name: 'Adicionar' }));
    expect(screen.getByText('Estes não parecem emails: fulano@.')).toBeInTheDocument();

    await user.clear(field);
    await user.type(field, 'rafa@example.com');
    await user.click(screen.getByRole('button', { name: 'Adicionar' }));
    expect(screen.getByText('Nenhum email novo para adicionar.')).toBeInTheDocument();
  });

  it('removes someone after confirming', async () => {
    const { user, backend } = renderAdmin();
    await user.click(await screen.findByRole('button', { name: 'Remover lia@example.com' }));
    await confirm(user, 'Remover do clube?', 'Remover');

    expect(await screen.findByText('5 pessoas no clube')).toBeInTheDocument();
    expect(screen.queryByText('lia@example.com')).not.toBeInTheDocument();
    await expect.poll(() => memberCount(backend)).toBe(5);
  });
});

describe('AdminPage, the round', () => {
  it('opens the first round', async () => {
    const { user } = renderAsMember(<AdminPage />, 'marina', { backend: emptyClub() });
    expect(await screen.findByText('Nenhuma rodada em andamento')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abrir indicações' }));
    expect(await screen.findByText('Rodada 1: indicações abertas')).toBeInTheDocument();
  });

  it('opens the vote without waiting for everyone, after confirming', async () => {
    const { user } = renderAdmin('nominating');
    expect(await screen.findByText('Rodada 4: indicações abertas')).toBeInTheDocument();
    expect(screen.getByText(/A votação abre quando todos responderem/)).toHaveTextContent(
      '3 de 6 responderam.',
    );
    await user.click(screen.getByRole('button', { name: 'Abrir a votação agora' }));
    await confirm(user, 'Abrir a votação sem esperar todos?', 'Abrir a votação agora');
    expect(await screen.findByText('Rodada 4: votação aberta')).toBeInTheDocument();
  });

  it('closes the vote early, and the book it chooses replaces the one being read', async () => {
    const { user, backend } = renderAdmin('voting');
    await user.click(await screen.findByRole('button', { name: 'Encerrar a votação agora' }));
    await confirm(user, 'Encerrar a votação sem esperar todos?', 'Encerrar a votação agora');
    expect(await screen.findByText('Rodada 4: apurando')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Apurar agora' }));
    expect(await screen.findByText('Rodada 5: indicações fechadas')).toBeInTheDocument();
    expect(screen.getByText(/^Lendo: /)).not.toHaveTextContent('Cem Anos de Solidão');
    expect((await cycleOf(backend, 'ciclo-3')).status).toBe('finished');
    expect((await cycleOf(backend, 'ciclo-4')).status).toBe('reading');
  });

  it('ends the book early and opens the next round', async () => {
    const { user } = renderAdmin('reading');
    await user.click(await screen.findByRole('button', { name: 'Encerrar a leitura agora' }));
    await confirm(user, 'Encerrar a leitura sem esperar todos?', 'Encerrar a leitura agora');
    expect(await screen.findByText('Rodada 4: indicações abertas')).toBeInTheDocument();
  });
});

describe('AdminPage, nominations while a book is being read', () => {
  it('opens them on request, and the book goes on', async () => {
    const { user, backend } = renderAdmin('reading');
    expect(await screen.findByText('Rodada 4: indicações fechadas')).toBeInTheDocument();
    expect(
      screen.getByText(/A próxima rodada abre quando todos terminarem ou no sábado/),
    ).toHaveTextContent('5 de 6 terminaram.');
    // The book has no page count, so there is no date to open by.
    expect(screen.getByText(/sem o número de páginas, não há data/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Liberar indicações' }));
    await confirm(user, 'Liberar as indicações agora?', 'Liberar indicações');
    expect(await screen.findByText('Rodada 4: indicações abertas')).toBeInTheDocument();

    expect(screen.getByText('Lendo: Cem Anos de Solidão')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Encerrar a leitura agora' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Liberar indicações' })).not.toBeInTheDocument();
    expect((await cycleOf(backend, 'ciclo-3')).status).toBe('reading');
  });

  it('still ends the book by hand, and the round goes on', async () => {
    const { user, backend } = renderAdmin('nominating');
    expect(await screen.findByText('Rodada 4: indicações abertas')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Encerrar a leitura agora' }));
    await confirm(user, 'Encerrar a leitura sem esperar todos?', 'Encerrar a leitura agora');

    await waitFor(() => {
      expect(screen.queryByText('Lendo: Cem Anos de Solidão')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Rodada 4: indicações abertas')).toBeInTheDocument();
    expect((await cycleOf(backend, 'ciclo-3')).status).toBe('finished');
    // The round was already open: no other one opens.
    expect((await cyclesOf(backend)).map((cycle) => cycle.number)).not.toContain(5);
  });

  it('starts a book chosen before the calendar when the one being read ends', async () => {
    const state = createDemoState(new Date(), 'voting');
    const chosen = state.cycles['ciclo-4'];
    const winner = state.cycles['ciclo-2']?.winner;
    if (!chosen || !winner) throw new Error('Sem as rodadas 2 e 4');
    Object.assign(chosen, { status: 'upcoming', winner: { ...winner, nominationId: 'ensaio' } });
    const backend = createDemoBackend({ state });
    const { user } = renderAsMember(<AdminPage />, 'marina', { backend });
    expect(await screen.findByText(/^Próxima leitura: /)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Encerrar a leitura agora' }));
    await confirm(user, 'Encerrar a leitura sem esperar todos?', 'Encerrar a leitura agora');
    // The chosen book is now the one being read, and round 5 may open early.
    expect(await screen.findByText('Rodada 5: indicações fechadas')).toBeInTheDocument();
    expect((await cycleOf(backend, 'ciclo-3')).status).toBe('finished');
    expect((await cycleOf(backend, 'ciclo-4')).status).toBe('reading');
  });
});

describe('AdminPage, the calendar of the book being read', () => {
  it('asks for the page count, and shows the calendar it sets', async () => {
    const { user, backend } = renderAdmin('reading');
    const panel = await screen.findByRole('region', { name: 'Leitura' });
    expect(
      within(panel).getByText('Sem o número de páginas, o calendário não sai: informe abaixo.'),
    ).toBeInTheDocument();
    const save = within(panel).getByRole('button', { name: 'Salvar' });
    expect(save).toBeDisabled();

    await user.type(within(panel).getByLabelText('Páginas'), '98');
    await user.click(save);
    expect(
      await within(panel).findByText(
        /^98 páginas, 12 por dia, contando de .+\. Reunião .+; as indicações abrem .+, 12h\.$/,
      ),
    ).toBeInTheDocument();
    expect((await cycleOf(backend, 'ciclo-3')).winner?.book.pages).toBe(98);
    // The round now has a date to open by itself.
    expect(screen.getByText(/As indicações abrem sozinhas .+, 12h, ou antes/)).toBeInTheDocument();
  });

  it('corrects a page count already given', async () => {
    const state = createDemoState(new Date(), 'reading');
    const reading = state.cycles['ciclo-3']?.winner;
    if (!reading) throw new Error('Sem a leitura');
    reading.book = { ...reading.book, pages: 400 };
    const backend = createDemoBackend({ state });
    const { user } = renderAsMember(<AdminPage />, 'marina', { backend });
    const panel = await screen.findByRole('region', { name: 'Leitura' });
    expect(within(panel).getByText(/^400 páginas/)).toBeInTheDocument();
    const field = within(panel).getByLabelText('Páginas');
    expect(field).toHaveAttribute('placeholder', '400');

    await user.type(field, '420');
    await user.click(within(panel).getByRole('button', { name: 'Salvar' }));
    expect(await within(panel).findByText(/^420 páginas/)).toBeInTheDocument();
    expect(field).toHaveValue(null);
  });
});

describe('AdminPage, a round nobody nominated in', () => {
  /** Round 4, opened while round 3's book is read, after everyone passed. */
  function emptyRound({ bookOver }: { bookOver: boolean }) {
    const state = createDemoState(new Date(), 'nominating');
    const cycle = state.cycles['ciclo-4'];
    const before = state.cycles['ciclo-3'];
    if (!cycle || !before) throw new Error('Sem as rodadas 3 e 4');
    Object.assign(cycle, { responses: 6, nominationIds: [] });
    state.nominations['ciclo-4'] = [];
    if (bookOver) Object.assign(before, { status: 'finished', finishedAt: new Date() });
    const backend = createDemoBackend({ state });
    return renderAsMember(<AdminPage />, 'marina', { backend });
  }

  it('ends it once everyone passed, leaving the next round to open', async () => {
    const { user, backend } = emptyRound({ bookOver: true });

    await user.click(await screen.findByRole('button', { name: 'Encerrar a rodada' }));
    const dialog = screen.getByRole('dialog', { name: 'Encerrar a rodada sem leitura?' });
    await user.click(within(dialog).getByRole('button', { name: 'Encerrar a rodada' }));
    expect((await cycleOf(backend, 'ciclo-4')).status).toBe('finished');
  });

  it('keeps it open while the book before it is still being read', async () => {
    const { backend } = emptyRound({ bookOver: false });

    expect(await screen.findByRole('button', { name: 'Encerrar a rodada' })).toBeDisabled();
    expect(
      screen.getByText(/A rodada só pode ser encerrada depois que a leitura atual terminar\./),
    ).toBeInTheDocument();
    expect((await cycleOf(backend, 'ciclo-4')).status).toBe('nominating');
  });
});
