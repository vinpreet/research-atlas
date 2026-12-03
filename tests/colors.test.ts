import { describe, expect, it } from 'vitest';
import { intensity, textOn, viridis } from '../src/lib/colors';
import { niceTicks } from '../src/components/TrendChart';

describe('colour scale', () => {
  it('maps 0 to pale yellow and 1 to deep purple (reversed Viridis)', () => {
    expect(viridis(0)).toBe('#fde725');
    expect(viridis(1)).toBe('#440154');
    expect(viridis(-3)).toBe('#fde725');
    expect(viridis(Number.NaN)).toBe('#fde725');
  });
  it('uses a log intensity so small counts stay visible', () => {
    expect(intensity(0, 100)).toBe(0);
    expect(intensity(100, 100)).toBe(1);
    expect(intensity(10, 100)).toBeGreaterThan(0.5);
  });
  it('picks readable text colours for light and dark cells', () => {
    expect(textOn('#fde725')).toBe('#0b1020');
    expect(textOn('#440154')).toBe('#ffffff');
  });
  it('niceTicks produces round axis steps covering the max', () => {
    expect(niceTicks(87)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(niceTicks(0)).toEqual([0]);
  });
});
