import { describe, expect, it } from 'vitest';

import { formatPages, timeLeft, timeToAct } from './format';

const now = new Date('2026-12-19T15:00:00Z');
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000);

describe('timeLeft', () => {
  it('says hours, then about an hour, then minutes', () => {
    expect(timeLeft(later(17 * 60 + 20), now)).toBe('17 horas');
    expect(timeLeft(later(2 * 60), now)).toBe('2 horas');
    expect(timeLeft(later(75), now)).toBe('cerca de 1 hora');
    expect(timeLeft(later(31), now)).toBe('cerca de 30 minutos');
    expect(timeLeft(later(4), now)).toBe('poucos minutos');
  });

  it('says days when far off, and nothing once it passed', () => {
    expect(timeLeft(later(3 * 24 * 60), now)).toBe('3 dias');
    expect(timeLeft(later(-1), now)).toBeNull();
  });
});

describe('timeToAct', () => {
  it('tells the member how long they have', () => {
    expect(timeToAct(later(17 * 60), 'indicar', now)).toBe('Você tem 17 horas para indicar.');
    expect(timeToAct(null, 'votar', now)).toBeNull();
  });
});

describe('formatPages', () => {
  it('shows the count, or -- when unknown', () => {
    expect(formatPages(212)).toBe('212 páginas');
    expect(formatPages(null)).toBe('--');
  });
});
