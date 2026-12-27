import { describe, expect, it } from 'vitest';
import { monthGrid, shiftMonth } from './month';

describe('Calendrier local', () => {
  it('complète les semaines du lundi au dimanche aux frontières de l’année', () => {
    const days = monthGrid('2026-01-21');
    expect(days[0]).toBe('2025-12-29');
    expect(days.at(-1)).toBe('2026-02-01');
    expect(days.length).toBe(35);
  });

  it('affiche six semaines si nécessaire et traverse le changement d’heure', () => {
    const days = monthGrid('2026-03-01');
    expect(days.length).toBe(42);
    expect(days.slice(-8, -5)).toEqual(['2026-03-29', '2026-03-30', '2026-03-31']);
  });

  it('limite la sélection au dernier jour du mois cible', () => {
    expect(shiftMonth('2024-01-31', 1)).toBe('2024-02-29');
    expect(shiftMonth('2025-03-31', -1)).toBe('2025-02-28');
    expect(shiftMonth('2026-12-31', 1)).toBe('2027-01-31');
  });
});
