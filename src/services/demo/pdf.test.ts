import { afterEach, describe, expect, it, vi } from 'vitest';

import { PDF_EDIT_WINDOW_MS, type PdfLanguage } from '@/domain/pdf';
import { answerAs, cycleOf, emptyClub, finishAs, MEMBERS, settle, soloRound } from '@/test/backend';
import { makeBook } from '@/test/factories';

import type { DemoBackend } from '.';

const denied = { code: 'permission-denied' };

/** A small file that starts like a PDF. */
function pdfBytes(size = 3000): Uint8Array {
  const bytes = new Uint8Array(size);
  bytes.set([0x25, 0x50, 0x44, 0x46, 0x2d]);
  return bytes;
}

const file = (name = 'livro.pdf', bytes = pdfBytes()) => ({ name, bytes, pages: 12 });

/** Round 1 is being read; rafa nominated it. */
async function reading() {
  const backend = emptyClub();
  const cycleId = await soloRound(backend);
  return { backend, cycleId };
}

async function as<T>(backend: DemoBackend, uid: string, action: () => Promise<T>): Promise<T> {
  backend.auth.signInAs(uid);
  try {
    return await action();
  } finally {
    backend.auth.signInAs('marina');
  }
}

const attachAs = (
  backend: DemoBackend,
  cycleId: string,
  uid: string,
  options: { upload?: ReturnType<typeof file>; language?: PdfLanguage } = {},
) =>
  as(backend, uid, () =>
    backend.club.attachReadingPdf({
      cycleId,
      uid,
      file: options.upload ?? file(),
      language: options.language,
    }),
  );

const removeAs = (backend: DemoBackend, cycleId: string, uid: string, language?: PdfLanguage) =>
  as(backend, uid, () => backend.club.removeReadingPdf({ cycleId, uid, language }));

async function readAs(
  backend: DemoBackend,
  cycleId: string,
  uid: string,
  language: PdfLanguage = 'pt',
) {
  const winner = (await cycleOf(backend, cycleId)).winner;
  const pdf = language === 'en' ? winner?.pdfEn : winner?.pdf;
  if (!pdf) throw new Error('Sem PDF anexado');
  return as(backend, uid, () => backend.club.readReadingPdf({ cycleId, pdf, language }));
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the reading's PDF", () => {
  it('is attached by whoever nominated the reading, and nobody else', async () => {
    const { backend, cycleId } = await reading();
    await expect(attachAs(backend, cycleId, 'julia')).rejects.toMatchObject(denied);
    await expect(attachAs(backend, cycleId, 'marina')).rejects.toMatchObject(denied);

    await attachAs(backend, cycleId, 'rafa');
    const { winner } = await cycleOf(backend, cycleId);
    expect(winner?.pdf).toMatchObject({ name: 'livro.pdf', size: 3000, chunks: 1, pages: 12 });
    expect(winner?.pdfAttachedAt).toBeInstanceOf(Date);
  });

  it('is read whole by any member', async () => {
    const { backend, cycleId } = await reading();
    const bytes = pdfBytes(5000);
    bytes[4999] = 42;
    await attachAs(backend, cycleId, 'rafa', { upload: file('livro.pdf', bytes) });
    expect(await readAs(backend, cycleId, 'lia')).toEqual(bytes);
  });

  it('refuses a file that is not a PDF', async () => {
    const { backend, cycleId } = await reading();
    const text = file('notas.pdf', new Uint8Array([1, 2, 3]));
    await expect(attachAs(backend, cycleId, 'rafa', { upload: text })).rejects.toMatchObject({
      code: 'invalid-data',
    });
  });

  /** What the reading's record says about its PDF right now. */
  async function recordOf(backend: DemoBackend, cycleId: string) {
    const { winner } = await cycleOf(backend, cycleId);
    const pdf = winner?.pdf ?? null;
    return { name: pdf?.name ?? null, id: pdf?.id ?? null, since: winner?.pdfAttachedAt ?? null };
  }

  it('can be replaced for a day after the first one, counting from the first', async () => {
    const { backend, cycleId } = await reading();
    await attachAs(backend, cycleId, 'rafa');
    const first = await recordOf(backend, cycleId);

    await attachAs(backend, cycleId, 'rafa', { upload: file('edição revista.pdf') });
    const second = await recordOf(backend, cycleId);
    expect(second.name).toBe('edição revista.pdf');
    expect(second.id).not.toBe(first.id);
    expect(second.since).toEqual(first.since);
  });

  it('can be removed within the day, and another attached', async () => {
    const { backend, cycleId } = await reading();
    await attachAs(backend, cycleId, 'rafa');
    await expect(removeAs(backend, cycleId, 'julia')).rejects.toMatchObject(denied);

    await removeAs(backend, cycleId, 'rafa');
    expect((await recordOf(backend, cycleId)).name).toBeNull();
    await attachAs(backend, cycleId, 'rafa');
    expect((await recordOf(backend, cycleId)).name).toBe('livro.pdf');
  });

  it('stays as it is once the day is over', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { backend, cycleId } = await reading();
    await attachAs(backend, cycleId, 'rafa');

    vi.setSystemTime(Date.now() + PDF_EDIT_WINDOW_MS + 1000);
    await expect(attachAs(backend, cycleId, 'rafa')).rejects.toMatchObject(denied);
    await expect(removeAs(backend, cycleId, 'rafa')).rejects.toMatchObject(denied);
    expect(await readAs(backend, cycleId, 'teo')).toHaveLength(3000);
  });

  it('cannot be read once it was replaced', async () => {
    const { backend, cycleId } = await reading();
    await attachAs(backend, cycleId, 'rafa');
    const old = (await cycleOf(backend, cycleId)).winner?.pdf;
    await attachAs(backend, cycleId, 'rafa');
    if (!old) throw new Error('Sem PDF anexado');
    await expect(
      as(backend, 'lia', () => backend.club.readReadingPdf({ cycleId, pdf: old })),
    ).rejects.toMatchObject({ code: 'unavailable' });
  });

  it('keeps an English PDF beside the Portuguese one, with its own day to change', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { backend, cycleId } = await reading();
    const ptBytes = pdfBytes(3000);
    ptBytes[2999] = 11;
    const enBytes = pdfBytes(4200);
    enBytes[4199] = 22;

    await attachAs(backend, cycleId, 'rafa', {
      upload: file('livro.pdf', ptBytes),
      language: 'pt',
    });
    // A day passes: the Portuguese PDF is locked, while English has not been attached yet.
    vi.setSystemTime(Date.now() + PDF_EDIT_WINDOW_MS + 1000);
    await expect(attachAs(backend, cycleId, 'rafa', { language: 'pt' })).rejects.toMatchObject(
      denied,
    );

    await attachAs(backend, cycleId, 'rafa', { upload: file('book.pdf', enBytes), language: 'en' });
    const { winner } = await cycleOf(backend, cycleId);
    expect(winner?.pdf).toMatchObject({ name: 'livro.pdf', size: 3000 });
    expect(winner?.pdfEn).toMatchObject({ name: 'book.pdf', size: 4200 });
    expect(winner?.pdfEnAttachedAt).toBeInstanceOf(Date);
    expect(await readAs(backend, cycleId, 'lia', 'pt')).toEqual(ptBytes);
    expect(await readAs(backend, cycleId, 'lia', 'en')).toEqual(enBytes);

    // Removing the English PDF leaves the Portuguese one intact.
    await removeAs(backend, cycleId, 'rafa', 'en');
    expect((await cycleOf(backend, cycleId)).winner?.pdfEn).toBeNull();
    expect(await readAs(backend, cycleId, 'lia', 'pt')).toEqual(ptBytes);
  });
});

describe('clearing the PDF', () => {
  it('waits for the reading after the book to be over, then any device clears it', async () => {
    const { backend, cycleId } = await reading();
    await attachAs(backend, cycleId, 'rafa');
    await attachAs(backend, cycleId, 'rafa', {
      upload: file('book.pdf', pdfBytes(3500)),
      language: 'en',
    });
    // The next book is chosen while this one is read, and replaces it.
    const next = await soloRound(backend, makeBook({ title: 'Livro seguinte' }));
    expect((await cycleOf(backend, cycleId)).status).toBe('finished');
    expect((await cycleOf(backend, next)).status).toBe('reading');

    // Whoever is still catching up keeps the PDF through the next reading.
    await expect(
      as(backend, 'teo', () => backend.flow.dropReadingPdf(cycleId)),
    ).rejects.toMatchObject(denied);
    expect(await readAs(backend, cycleId, 'teo')).toHaveLength(3000);

    // Everyone finishing the next book opens the round after it; that round's
    // winner replaces it, and only then is the reading after this book over.
    for (const uid of MEMBERS) await finishAs(backend, next, uid);
    await settle(backend);
    expect((await cycleOf(backend, next)).status).toBe('reading');
    expect(await readAs(backend, cycleId, 'teo')).toHaveLength(3000);
    const third = 'ciclo-3';
    await answerAs(backend, third, 'julia', makeBook({ title: 'Terceiro livro' }));
    for (const uid of MEMBERS.filter((member) => member !== 'julia')) {
      await answerAs(backend, third, uid, null);
    }
    await settle(backend);
    expect((await cycleOf(backend, next)).status).toBe('finished');
    const cleared = await cycleOf(backend, cycleId);
    expect(cleared.winner?.pdf).toBeNull();
    expect(cleared.winner?.pdfEn).toBeNull();
    await expect(
      as(backend, 'teo', () =>
        backend.club.readReadingPdf({
          cycleId,
          pdf: { id: 'x', name: 'livro.pdf', size: 3000, chunks: 1, pages: 12 },
        }),
      ),
    ).rejects.toMatchObject({ code: 'unavailable' });
    await expect(
      as(backend, 'teo', () =>
        backend.club.readReadingPdf({
          cycleId,
          language: 'en',
          pdf: { id: 'y', name: 'book.pdf', size: 3500, chunks: 1, pages: 12 },
        }),
      ),
    ).rejects.toMatchObject({ code: 'unavailable' });
  });
});
