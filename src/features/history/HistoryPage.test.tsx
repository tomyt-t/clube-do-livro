import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { emptyClub, soloRound } from '@/test/backend';
import { makeBook } from '@/test/factories';
import { renderAsMember } from '@/test/render';

import { HistoryPage } from './HistoryPage';

async function record(title: string) {
  const heading = await screen.findByRole('heading', { level: 2, name: title });
  const section = heading.closest('section');
  if (!section) throw new Error(`Sem seção para ${title}`);
  return within(section);
}

describe('HistoryPage', () => {
  it('puts every chosen reading on the shelf and below it, newest first', async () => {
    renderAsMember(<HistoryPage />);

    const shelf = await screen.findByRole('navigation', { name: 'Estante' });
    expect(
      within(shelf)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual([
      'Leitura nº 3: Cem Anos de Solidão',
      'Leitura nº 2: Torto Arado',
      'Leitura nº 1: A Hora da Estrela',
    ]);
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(['Cem Anos de Solidão', 'Torto Arado', 'A Hora da Estrela']);
  });

  it('charts each vote with first and second choices, and keeps the numbers at hand', async () => {
    renderAsMember(<HistoryPage />);
    const round = await record('Torto Arado');

    expect(round.getByText(/Escolhida no desempate\./)).toBeInTheDocument();
    expect(await round.findByText('6 de 6 votaram')).toBeInTheDocument();
    expect(
      await round.findByText('Torto Arado: 4 votos, 3 como 1ª opção, venceu.'),
    ).toBeInTheDocument();
    expect(
      round.getByText('Ensaio sobre a Cegueira: 4 votos, 1 como 1ª opção.'),
    ).toBeInTheDocument();

    const table = round.getByRole('table');
    expect(
      within(table).getByRole('rowheader', { name: 'Torto Arado' }).closest('tr'),
    ).toHaveTextContent('Torto Arado431');
  });

  it('explains how a draw came out, so anyone can check it', async () => {
    renderAsMember(<HistoryPage />);
    const round = await record('Cem Anos de Solidão');

    expect(round.getByText('Como foi o sorteio')).toBeInTheDocument();
    const note = await round.findByText(
      /nesta ordem da cédula: O Avesso da Pele, Cem Anos de Solidão e Quarto de Despejo/,
    );
    expect(note).toHaveTextContent('sorteio por número pseudoaleatório');
    expect(note).toHaveTextContent('deixa resto 1, então venceu a 2ª da lista');
  });

  it('opens a round from the shelf', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const { user } = renderAsMember(<HistoryPage />);

    await user.click(
      await screen.findByRole('button', { name: 'Leitura nº 1: A Hora da Estrela' }),
    );
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
  });

  it('says so when no reading was chosen yet', async () => {
    renderAsMember(<HistoryPage />, 'marina', { backend: emptyClub() });
    expect(
      await screen.findByRole('heading', { name: 'Nada no histórico ainda' }),
    ).toBeInTheDocument();
  });

  it('offers readable PDFs in Portuguese and in English while the next reading is in progress', async () => {
    const backend = emptyClub();
    const first = await soloRound(backend, makeBook({ title: 'Torto Arado' }));
    const bytes = new TextEncoder().encode('%PDF-1.7'.padEnd(3000, ' '));
    backend.auth.signInAs('rafa');
    await backend.club.attachReadingPdf({
      cycleId: first,
      uid: 'rafa',
      file: { name: 'Torto Arado.pdf', bytes, pages: 12 },
    });
    await backend.club.attachReadingPdf({
      cycleId: first,
      uid: 'rafa',
      language: 'en',
      file: { name: 'Crooked Plow.pdf', bytes, pages: 12 },
    });
    backend.auth.signInAs('marina');
    await soloRound(backend, makeBook({ title: 'Cem Anos de Solidão' }));

    renderAsMember(<HistoryPage />, 'lia', { backend });
    const round = await record('Torto Arado');
    expect(round.getByRole('link', { name: 'Ler em português' })).toHaveAttribute(
      'href',
      `/ler/${first}`,
    );
    expect(round.getByRole('link', { name: 'Ler em inglês' })).toHaveAttribute(
      'href',
      `/ler/${first}/en`,
    );
    expect(
      round.getByText('Os PDFs ficam aqui até a leitura seguinte terminar.'),
    ).toBeInTheDocument();
  });
});
