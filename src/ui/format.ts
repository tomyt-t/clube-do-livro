/** Dates and counts the way the club reads them, in Brazilian Portuguese. */

const DAY_MONTH = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
const WEEKDAY_DAY_MONTH = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'short',
});

const MOMENT = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

/** "sáb., 30 de nov., 20:15": a day and a time of day. */
export function formatMoment(date: Date): string {
  return MOMENT.format(date);
}

/** "9,6 MB", "512 KB". */
export function formatSize(bytes: number): string {
  const megabyte = 1_000_000;
  if (bytes >= megabyte) {
    const megabytes = (bytes / megabyte).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    return `${megabytes} MB`;
  }
  return `${String(Math.max(Math.round(bytes / 1000), 1))} KB`;
}

/** "8 de out." */
export function formatDay(date: Date): string {
  return DAY_MONTH.format(date);
}

/** "sexta, 21 de nov.": weekday without "-feira", as people say it. */
export function formatWeekday(date: Date): string {
  return WEEKDAY_DAY_MONTH.format(date).replace('-feira', '');
}

/** "Até sábado, 21 de nov." (the month abbreviation already ends the sentence). */
export function until(deadline: Date | null): string | null {
  if (!deadline) return null;
  const day = formatWeekday(deadline);
  return `Até ${day}${day.endsWith('.') ? '' : '.'}`;
}

export interface Verb {
  one: string;
  many: string;
  nobody: string;
}

export const RESPONDED: Verb = {
  one: 'respondeu',
  many: 'responderam',
  nobody: 'Ninguém respondeu ainda.',
};

export const VOTED: Verb = { one: 'votou', many: 'votaram', nobody: 'Ninguém votou ainda.' };

export const FINISHED: Verb = {
  one: 'terminou',
  many: 'terminaram',
  nobody: 'Ninguém terminou ainda.',
};

/** "Ninguém votou ainda.", "1 pessoa votou.", "3 pessoas votaram." */
export function peopleWho(count: number, verb: Verb): string {
  if (count === 0) return verb.nobody;
  return count === 1 ? `1 pessoa ${verb.one}.` : `${String(count)} pessoas ${verb.many}.`;
}

/**
 * "3 de 6 responderam.", as in the prototype; without a known total it
 * falls back to "3 pessoas responderam.".
 */
export function peopleOutOf(count: number, total: number, verb: Verb): string {
  if (total <= 0) return peopleWho(count, verb);
  if (count === 0) return verb.nobody;
  return `${String(count)} de ${String(total)} ${count === 1 ? verb.one : verb.many}.`;
}

/** "1 leitura", "3 leituras". */
export function countOf(count: number, one: string, many: string): string {
  return `${String(count)} ${count === 1 ? one : many}`;
}

/** "A, B e C". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} e ${names.at(-1) ?? ''}`;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * How long until a deadline, said the way people say it: "17 horas",
 * "cerca de 1 hora", "cerca de 30 minutos", "poucos minutos". Null once it
 * has passed.
 */
export function timeLeft(deadline: Date, now: Date = new Date()): string | null {
  const left = deadline.getTime() - now.getTime();
  if (left <= 0) return null;
  if (left >= 2 * DAY_MS) return `${String(Math.floor(left / DAY_MS))} dias`;
  if (left >= 2 * HOUR_MS) return `${String(Math.floor(left / HOUR_MS))} horas`;
  if (left >= HOUR_MS) return 'cerca de 1 hora';
  const minutes = Math.round(left / MINUTE_MS / 5) * 5;
  return minutes >= 10 ? `cerca de ${String(minutes)} minutos` : 'poucos minutos';
}

/** "Você tem 17 horas para indicar.", or null once the deadline passed. */
export function timeToAct(deadline: Date | null, action: string, now: Date = new Date()) {
  const left = deadline ? timeLeft(deadline, now) : null;
  return left ? `Você tem ${left} para ${action}.` : null;
}

/** "sábado, 19 de dez., 12h": a day of the club's calendar (always at noon). */
export function formatNoon(date: Date): string {
  return `${formatWeekday(date)}, 12h`;
}

/** "212 páginas", or "--" when the count is not known. */
export function formatPages(pages: number | null | undefined): string {
  return pages ? `${pages.toLocaleString('pt-BR')} páginas` : '--';
}
