import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { planReading } from '@/domain/schedule';
import { createDemoBackend, createDemoState, type DemoScenario } from '@/services/demo';
import { openNominations } from '@/services/election';
import { answerAs, cycleOf, emptyClub, settle, soloRound, voteAs } from '@/test/backend';
import { makeBook } from '@/test/factories';
import { renderAsMember } from '@/test/render';
import { formatDay, formatNoon, formatWeekday } from '@/ui/format';

import { ReadingPage } from './ReadingPage';

// pdf.js needs a real browser; here every file that starts like a PDF has twelve pages.
vi.mock('@/features/reader/pdfjs', () => ({ countPages: () => Promise.resolve(12) }));

afterEach(() => {
  vi.useRealTimers();
});

/** A moment in Brasília time (UTC−3). */
const brt = (iso: string) => new Date(`${iso}-03:00`);

/** Moves the clock (and only the clock) to `moment`. */
function clockAt(moment: Date) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(moment);
}

/** A demo club at `scenario`, where `uid` has not marked the book being read (round 3) as finished. */
function unfinishedBy(uid: string, scenario: DemoScenario) {
  const state = createDemoState(new Date(), scenario);
  const readers = (state.readers['ciclo-3'] ?? []).filter((reader) => reader !== uid);
  state.readers['ciclo-3'] = readers;
  const reading = state.cycles['ciclo-3'];
  if (reading) reading.finishedReaders = readers.length;
  return { state, backend: createDemoBackend({ state }) };
}

async function nextSection() {
  const heading = await screen.findByRole('heading', { name: 'Próxima leitura' });
  const section = heading.closest('section');
  if (!section) throw new Error('Próxima leitura sem seção');
  return within(section);
}

describe('ReadingPage', () => {
  it('shows the book being read and how the club chose it', async () => {
    renderAsMember(<ReadingPage />);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Cem Anos de Solidão' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Gabriel García Márquez')).toBeInTheDocument();
    expect(screen.getByText('Leitura nº 3')).toBeInTheDocument();
    expect(screen.getByText('no sorteio')).toBeInTheDocument();
    expect(screen.getByText('3 leituras')).toBeInTheDocument();

    expect(screen.getByText(/Sete gerações da família Buendía/)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Abrir o link/ });
    expect(link).toHaveAttribute('href', expect.stringContaining('pt.wikipedia.org'));
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('folds a long synopsis and credits where it came from', async () => {
    const backend = emptyClub();
    const synopsis = `${'Uma frase da sinopse. '.repeat(30)}Fim.`;
    await soloRound(backend, makeBook({ synopsis, synopsisSource: 'wikipedia' }));

    const { user } = renderAsMember(<ReadingPage />, 'marina', { backend });
    const more = await screen.findByRole('button', { name: 'Ler mais' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('Sinopse: Wikipédia.')).toBeInTheDocument();

    await user.click(more);
    expect(screen.getByRole('button', { name: 'Mostrar menos' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('offers the link as a button when there is no synopsis text', async () => {
    const backend = emptyClub();
    await soloRound(backend, makeBook({ synopsis: null }));

    renderAsMember(<ReadingPage />, 'marina', { backend });
    expect(await screen.findByRole('link', { name: /Ler sinopse/ })).toHaveAttribute(
      'href',
      'https://example.com/torto-arado',
    );
  });

  it('invites members to nominate while nominations are open', async () => {
    renderAsMember(<ReadingPage />);
    const next = await nextSection();

    expect(next.getByText('Indicações abertas')).toBeInTheDocument();
    expect(await next.findByText(/3 de 6 responderam\./)).toBeInTheDocument();
    expect(await next.findByRole('link', { name: 'Indicar' })).toHaveAttribute('href', '/votacao');
  });

  it('puts a round opened while the book is read above the book, and only there', async () => {
    renderAsMember(<ReadingPage />);
    const heading = await screen.findByRole('heading', { name: 'Próxima leitura' });
    const book = await screen.findByRole('heading', { level: 2, name: 'Cem Anos de Solidão' });

    expect(heading.compareDocumentPosition(book) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole('heading', { name: 'Próxima leitura' })).toHaveLength(1);
  });

  it('tells members who already answered, without asking again', async () => {
    renderAsMember(<ReadingPage />, 'rafa');
    const next = await nextSection();

    expect(await next.findByText(/Você já respondeu\./)).toBeInTheDocument();
    expect(next.getByRole('link', { name: 'Acompanhar' })).toBeInTheDocument();
    expect(next.queryByRole('link', { name: 'Indicar' })).not.toBeInTheDocument();
  });

  it('points to the vote and remembers who voted', async () => {
    const backend = emptyClub();
    const cycleId = await openNominations(backend.admin, []);
    const rafa = `${await answerAs(backend, cycleId, 'rafa')}`;
    const julia = `${await answerAs(backend, cycleId, 'julia')}`;
    for (const uid of ['marina', 'teo', 'bruno', 'lia'])
      await answerAs(backend, cycleId, uid, null);
    await settle(backend);
    await voteAs(backend, { cycleId, uid: 'lia', choices: [rafa, julia] });

    renderAsMember(<ReadingPage />, 'lia', { backend });
    const next = await nextSection();

    expect(
      await screen.findByRole('heading', { name: 'Nenhuma leitura em andamento' }),
    ).toBeInTheDocument();
    expect(next.getByText('Votação aberta')).toBeInTheDocument();
    expect(await next.findByText('1 de 6 votou. Você já votou.')).toBeInTheDocument();
  });

  it('shows the book the next round chose in place of the one it replaced', async () => {
    const backend = emptyClub();
    await soloRound(backend, makeBook({ title: 'Livro de rafa' }));
    await soloRound(backend, makeBook({ title: 'Livro seguinte' }));

    renderAsMember(<ReadingPage />, 'marina', { backend });
    const next = await nextSection();

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Livro seguinte' }),
    ).toBeInTheDocument();
    expect(screen.getByText('sem disputa')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Livro de rafa' })).not.toBeInTheDocument();
    expect(next.getByText('Nenhuma votação aberta')).toBeInTheDocument();
  });

  it('shows a book chosen before the calendar, waiting its turn', async () => {
    const state = createDemoState(new Date(), 'voting');
    const chosen = state.cycles['ciclo-4'];
    const winner = state.cycles['ciclo-2']?.winner;
    if (!chosen || !winner) throw new Error('Sem as rodadas 2 e 4');
    Object.assign(chosen, { status: 'upcoming', winner: { ...winner, nominationId: 'ensaio' } });
    renderAsMember(<ReadingPage />, 'marina', { backend: createDemoBackend({ state }) });
    const next = await nextSection();

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Cem Anos de Solidão' }),
    ).toBeInTheDocument();
    expect(next.getByText('Torto Arado')).toBeInTheDocument();
    expect(next.getByText(/Começa quando a leitura atual terminar/)).toBeInTheDocument();
  });

  it('tells members how long they have to nominate', async () => {
    const state = createDemoState(new Date(), 'nominating');
    const round = state.cycles['ciclo-4'];
    if (!round) throw new Error('Sem a rodada 4');
    round.nominationDeadline = new Date(Date.now() + (17 * 60 + 30) * 60_000);
    renderAsMember(<ReadingPage />, 'marina', { backend: createDemoBackend({ state }) });
    const next = await nextSection();

    expect(await next.findByText(/Você tem 17 horas para indicar\./)).toBeInTheDocument();
  });

  it('asks members who did not finish the book to finish it before nominating', async () => {
    const { backend } = unfinishedBy('marina', 'nominating');
    renderAsMember(<ReadingPage />, 'marina', { backend });
    const next = await nextSection();

    expect(
      await next.findByText(
        'Você precisa terminar o livro para indicar. Marque “Terminei o livro” logo abaixo dele.',
      ),
    ).toBeInTheDocument();
    expect(next.getByText('Indicações abertas')).toBeInTheDocument();
    expect(next.queryByRole('link', { name: 'Indicar' })).not.toBeInTheDocument();
  });

  it('asks members who did not finish the book to finish it before voting', async () => {
    const { backend } = unfinishedBy('marina', 'voting');
    renderAsMember(<ReadingPage />, 'marina', { backend });
    const next = await nextSection();

    expect(
      await next.findByText(
        'Você precisa terminar o livro para votar. Marque “Terminei o livro” logo abaixo dele.',
      ),
    ).toBeInTheDocument();
    expect(next.queryByRole('link', { name: 'Votar' })).not.toBeInTheDocument();
  });

  it('says plainly when nothing is going on', async () => {
    renderAsMember(<ReadingPage />, 'marina', { backend: emptyClub() });

    expect(
      await screen.findByRole('heading', { name: 'Nenhuma leitura em andamento' }),
    ).toBeInTheDocument();
    expect((await nextSection()).getByText('Nenhuma votação aberta')).toBeInTheDocument();
  });
});

describe('Terminei o livro', () => {
  const readingClub = () => createDemoBackend({ state: createDemoState(new Date(), 'reading') });

  it('asks before marking, then names everyone who finished', async () => {
    const { user } = renderAsMember(<ReadingPage />, 'marina', { backend: readingClub() });

    expect(await screen.findByRole('heading', { name: 'Terminou o livro?' })).toBeInTheDocument();
    expect(screen.getByText('5 de 6 terminaram.')).toBeInTheDocument();
    expect(
      await screen.findByText('Já terminaram: Bruno, Júlia, Lia, Rafa e Téo.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Terminei o livro' }));
    const dialog = screen.getByRole('dialog', { name: 'Terminou o livro?' });
    await user.click(within(dialog).getByRole('button', { name: 'Terminei o livro' }));

    expect(
      await screen.findByRole('heading', { name: 'Você terminou o livro' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Marcado.')).toBeInTheDocument();
    expect(screen.getByText('6 de 6 terminaram.')).toBeInTheDocument();
    expect(
      await screen.findByText('Já terminaram: Bruno, Júlia, Lia, Marina, Rafa e Téo.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Terminei o livro' })).not.toBeInTheDocument();
  });

  it('says what marking it leads to, with or without the next round already open', async () => {
    const dialogOf = async (backend: ReturnType<typeof createDemoBackend>) => {
      const { user, unmount } = renderAsMember(<ReadingPage />, 'marina', { backend });
      await user.click(await screen.findByRole('button', { name: 'Terminei o livro' }));
      const text = screen.getByRole('dialog', { name: 'Terminou o livro?' }).textContent;
      unmount();
      return text;
    };

    expect(await dialogOf(readingClub())).toContain(
      'Marque só se leu até a última página. Quando todos terminarem, as indicações da próxima leitura abrem. Não dá para desmarcar.',
    );
    expect(await dialogOf(unfinishedBy('marina', 'nominating').backend)).toContain(
      'Marque só se leu até a última página. A próxima leitura já está sendo escolhida. Não dá para desmarcar.',
    );
  });

  it('remembers who already finished', async () => {
    renderAsMember(<ReadingPage />, 'rafa', { backend: readingClub() });
    expect(
      await screen.findByRole('heading', { name: 'Você terminou o livro' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Marcado.')).toBeInTheDocument();
  });

  it('warns that only who finished takes part in the next round, from round 3 on', async () => {
    const gated = 'Só quem terminou indica e vota na próxima rodada.';
    renderAsMember(<ReadingPage />, 'marina', { backend: readingClub() });
    expect(await screen.findByText(new RegExp(gated))).toBeInTheDocument();
    cleanup();

    const backend = emptyClub();
    await soloRound(backend);
    renderAsMember(<ReadingPage />, 'marina', { backend });
    expect(
      await screen.findByText(/Marque só quando tiver lido até a última página\./),
    ).not.toHaveTextContent(gated);
  });
});

describe('ReadingPage, the reading plan', () => {
  /** Rafa's book, chosen on Monday 7 Dec in the afternoon; the club meets on Sunday 20 Dec at 98 pages. */
  async function chosenOnMonday(pages: number | null = null) {
    clockAt(brt('2026-12-07T15:00:00'));
    const backend = emptyClub();
    const cycleId = await soloRound(backend, makeBook({ title: 'Torto Arado', pages }));
    return { backend, cycleId };
  }

  it('asks whoever nominated the book for its page count, then shows the pace', async () => {
    const { backend, cycleId } = await chosenOnMonday();
    const { user } = renderAsMember(<ReadingPage />, 'rafa', { backend });

    expect(
      await screen.findByText(
        'Páginas: --. O calendário da leitura sai quando o número de páginas for informado.',
      ),
    ).toBeInTheDocument();
    const field = await screen.findByLabelText('Quantas páginas tem o livro?');
    const save = screen.getByRole('button', { name: 'Salvar' });
    expect(save).toBeDisabled();
    await user.type(field, '0');
    expect(save).toBeDisabled();

    await user.clear(field);
    await user.type(field, '98');
    await user.click(save);
    const plan = planReading(brt('2026-12-07T15:00:00'), 98);
    expect(await screen.findByText(/^98 páginas, 12 por dia\./)).toHaveTextContent(
      `Reunião ${formatWeekday(plan.meeting)}`,
    );
    expect(
      screen.getByText('Hoje é o dia 1 de 9: o clube deve estar na página 12.'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Quantas páginas tem o livro?')).not.toBeInTheDocument();
    expect((await cycleOf(backend, cycleId)).winner?.book.pages).toBe(98);
  });

  it('asks the organizer too, and nobody else', async () => {
    const { backend } = await chosenOnMonday();
    renderAsMember(<ReadingPage />, 'marina', { backend });
    expect(await screen.findByLabelText('Quantas páginas tem o livro?')).toBeInTheDocument();
    cleanup();

    renderAsMember(<ReadingPage />, 'lia', { backend });
    expect(await screen.findByText(/^Páginas: --\./)).toBeInTheDocument();
    expect(screen.queryByLabelText('Quantas páginas tem o livro?')).not.toBeInTheDocument();
  });

  it('says where the club should be today, and when it meets', async () => {
    const { backend } = await chosenOnMonday(98);
    const plan = planReading(brt('2026-12-07T15:00:00'), 98);
    clockAt(brt('2026-12-10T13:00:00'));
    renderAsMember(<ReadingPage />, 'lia', { backend });

    expect(
      await screen.findByText('Hoje é o dia 4 de 9: o clube deve estar na página 48.'),
    ).toBeInTheDocument();
    const meeting = screen.getByText('Reunião', { selector: 'dt' }).nextElementSibling;
    expect(meeting).toHaveTextContent(formatDay(plan.meeting));
    expect(screen.getByText('Páginas', { selector: 'dt' }).nextElementSibling).toHaveTextContent(
      '98',
    );
  });

  it('says when the count starts for a book chosen before the Monday', async () => {
    clockAt(brt('2026-12-02T15:00:00'));
    const backend = emptyClub();
    await soloRound(backend, makeBook({ title: 'Torto Arado', pages: 98 }));
    renderAsMember(<ReadingPage />, 'lia', { backend });

    expect(
      await screen.findByText(`A contagem começa ${formatNoon(brt('2026-12-07T12:00:00'))}.`),
    ).toBeInTheDocument();
  });
});

describe('ReadingPage, the materials of the reading', () => {
  // With a page count, nobody is asked for one: the materials form is the only one.
  async function readingBy(
    uid: string,
    book = makeBook({ title: 'Torto Arado', synopsis: null, synopsisUrl: null, pages: 212 }),
  ) {
    const backend = emptyClub();
    await soloRound(backend, book);
    return { ...renderAsMember(<ReadingPage />, uid, { backend }), backend };
  }

  it('lets only whoever nominated the reading add or change its link', async () => {
    const { user } = await readingBy('rafa');
    await user.click(await screen.findByRole('button', { name: 'Editar link, sinopse e PDF' }));
    const field = screen.getByLabelText('Link da leitura');

    await user.type(field, 'pt.wikipedia.org/wiki/Torto_Arado');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(screen.getByText('Use um link completo, começando com https://.')).toBeInTheDocument();

    await user.clear(field);
    await user.type(field, 'https://pt.wikipedia.org/wiki/Torto_Arado');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    const link = await screen.findByRole('link', { name: /pt\.wikipedia\.org/ });
    expect(link).toHaveAttribute('href', 'https://pt.wikipedia.org/wiki/Torto_Arado');
  });

  it('adds a PDF link, and shows only the synopsis link when asked', async () => {
    const { user } = await readingBy(
      'rafa',
      makeBook({
        title: 'Torto Arado',
        synopsis: 'Duas irmãs no sertão baiano.',
        synopsisUrl: 'https://pt.wikipedia.org/wiki/Torto_Arado',
        pages: 212,
      }),
    );
    expect(await screen.findByText('Duas irmãs no sertão baiano.')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Editar link, sinopse e PDF' }));

    await user.click(screen.getByRole('radio', { name: 'Só o link' }));
    await user.type(screen.getByLabelText('Link do PDF'), 'http://drive.google.com/torto');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(screen.getByText('Use um link completo, começando com https://.')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Link do PDF'));
    await user.type(screen.getByLabelText('Link do PDF'), 'https://drive.google.com/torto');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    const pdf = await screen.findByRole('link', { name: /Abrir o PDF/ });
    expect(pdf).toHaveAttribute('href', 'https://drive.google.com/torto');
    expect(screen.getByRole('link', { name: /Ler sinopse/ })).toBeInTheDocument();
    expect(screen.queryByText('Duas irmãs no sertão baiano.')).not.toBeInTheDocument();
  });

  it('shows nothing to edit to anyone else', async () => {
    await readingBy('lia');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Torto Arado' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Editar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Anexar PDF/ })).not.toBeInTheDocument();
  });
});

describe("ReadingPage, the reading's PDF", () => {
  /** A small file that starts like a PDF. */
  function pdfFile(name: string, start = '%PDF-1.7') {
    return new File([start.padEnd(3000, ' ')], name, { type: 'application/pdf' });
  }

  async function readingBy(uid: string) {
    const backend = emptyClub();
    const cycleId = await soloRound(backend, makeBook({ title: 'Torto Arado' }));
    return { ...renderAsMember(<ReadingPage />, uid, { backend }), backend, cycleId };
  }

  it('is attached in Portuguese and in English by whoever nominated the reading, then offered to read on the site', async () => {
    const { user } = await readingBy('rafa');
    expect(
      await screen.findByRole('button', { name: 'Anexar PDF em português' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anexar PDF em inglês' })).toBeInTheDocument();
    expect(screen.getByText(/Opcional, para obras em domínio público/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Ler em / })).not.toBeInTheDocument();

    await user.upload(
      screen.getByLabelText('Arquivo PDF em português'),
      pdfFile('Torto Arado.pdf'),
    );
    expect(
      await screen.findByText('PDF em português: Torto Arado.pdf (12 páginas, 3 KB).'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Dá para trocar ou tirar até /)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trocar PDF em português' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ler em português' })).toHaveAttribute(
      'href',
      '/ler/ciclo-1',
    );
    expect(screen.queryByRole('link', { name: 'Ler em inglês' })).not.toBeInTheDocument();

    await user.upload(screen.getByLabelText('Arquivo PDF em inglês'), pdfFile('Crooked Plow.pdf'));
    expect(
      await screen.findByText('PDF em inglês: Crooked Plow.pdf (12 páginas, 3 KB).'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trocar PDF em inglês' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ler em português' })).toHaveAttribute(
      'href',
      '/ler/ciclo-1',
    );
    expect(screen.getByRole('link', { name: 'Ler em inglês' })).toHaveAttribute(
      'href',
      '/ler/ciclo-1/en',
    );
  });

  it('says what is wrong with a file that is not a PDF', async () => {
    const { user } = await readingBy('rafa');
    const input = await screen.findByLabelText('Arquivo PDF em português');
    await user.upload(input, pdfFile('notas.pdf', 'só um texto'));
    expect(await screen.findByText('Este arquivo não é um PDF.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anexar PDF em português' })).toBeInTheDocument();
  });

  it('can be taken away within the day, leaving room for another without touching the other language', async () => {
    const { user } = await readingBy('rafa');
    await user.upload(
      await screen.findByLabelText('Arquivo PDF em português'),
      pdfFile('Torto Arado.pdf'),
    );
    await user.upload(screen.getByLabelText('Arquivo PDF em inglês'), pdfFile('Crooked Plow.pdf'));
    await screen.findByText('PDF em inglês: Crooked Plow.pdf (12 páginas, 3 KB).');

    await user.click(screen.getByRole('button', { name: 'Tirar PDF em português' }));
    const dialog = screen.getByRole('dialog', { name: 'Tirar o PDF em português?' });
    await user.click(within(dialog).getByRole('button', { name: 'Tirar' }));

    expect(
      await screen.findByRole('button', { name: 'Anexar PDF em português' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Dá para anexar outro até /)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ler em português' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ler em inglês' })).toHaveAttribute(
      'href',
      '/ler/ciclo-1/en',
    );
  });

  it('keeps the English upload open after the Portuguese edit window ends', async () => {
    clockAt(brt('2026-12-01T12:00:00'));
    const { backend, cycleId } = await readingBy('rafa');
    const bytes = new TextEncoder().encode('%PDF-1.7'.padEnd(3000, ' '));
    backend.auth.signInAs('rafa');
    await backend.club.attachReadingPdf({
      cycleId,
      uid: 'rafa',
      file: { name: 'Torto Arado.pdf', bytes, pages: 12 },
    });
    cleanup();

    clockAt(brt('2026-12-03T12:00:00'));
    renderAsMember(<ReadingPage />, 'rafa', { backend });
    expect(await screen.findByText('O prazo para trocar ou tirar terminou.')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Trocar PDF em português' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anexar PDF em inglês' })).toBeInTheDocument();
  });

  it('opens each language where this device stopped, for every member', async () => {
    const { backend, cycleId } = await readingBy('rafa');
    const bytes = new TextEncoder().encode('%PDF-1.7'.padEnd(3000, ' '));
    backend.auth.signInAs('rafa');
    await backend.club.attachReadingPdf({
      cycleId,
      uid: 'rafa',
      file: { name: 'Torto Arado.pdf', bytes, pages: 12 },
    });
    await backend.club.attachReadingPdf({
      cycleId,
      uid: 'rafa',
      language: 'en',
      file: { name: 'Crooked Plow.pdf', bytes, pages: 12 },
    });
    cleanup();

    localStorage.setItem(`clube:leitor:pagina:${cycleId}`, '37');
    localStorage.setItem(`clube:leitor:pagina:${cycleId}.en`, '14');
    renderAsMember(<ReadingPage />, 'lia', { backend });
    const ptLink = await screen.findByRole('link', { name: 'Continuar na página 37 em português' });
    expect(ptLink).toHaveAttribute('href', '/ler/ciclo-1');
    const enLink = screen.getByRole('link', { name: 'Continuar na página 14 em inglês' });
    expect(enLink).toHaveAttribute('href', '/ler/ciclo-1/en');
    expect(screen.queryByRole('button', { name: /Trocar PDF/ })).not.toBeInTheDocument();
    localStorage.clear();
  });
});
