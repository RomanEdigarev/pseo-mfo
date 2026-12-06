import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadMetrika, metrikaPageUrl, sendMetrikaGoal } from '../metrika';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Metrika', () => {
  it('queues initialization once and preserves early page views and goals', () => {
    const append = vi.fn();
    vi.stubGlobal('window', {});
    vi.stubGlobal('document', { head: { append }, createElement: () => ({}) });

    const counterId = 12345678;
    const url = 'https://example.org/kalkulyator/bankrotstvo';
    const ym = loadMetrika(counterId);
    ym(counterId, 'hit', url, { referer: '' });
    expect(sendMetrikaGoal(counterId, 'calc_bfl_complete')).toBe(true);
    expect(loadMetrika(counterId)).toBe(ym);

    expect(append).toHaveBeenCalledTimes(1);
    expect(append).toHaveBeenCalledWith({
      async: true,
      src: 'https://mc.yandex.ru/metrika/tag.js',
    });
    expect(ym.a).toEqual([
      [counterId, 'init', {
        defer: true,
        clickmap: false,
        trackLinks: false,
        trackHash: false,
        webvisor: false,
        sendTitle: false,
        disableYtm: true,
      }],
      [counterId, 'hit', url, { referer: '' }],
      [counterId, 'reachGoal', 'calc_bfl_complete'],
    ]);
  });

  it('keeps attribution tags in page views and omits unrelated query parameters', () => {
    vi.stubGlobal('window', { location: {
      origin: 'https://example.org',
      search: '?yclid=42&utm_source=yandex&amount=10000',
    } });

    expect(metrikaPageUrl('/zaimy/na-30-dney')).toBe('https://example.org/zaimy/na-30-dney?yclid=42&utm_source=yandex');
  });

  it('sends offer_click without parameters and skips a missing counter', () => {
    const ym = vi.fn();
    vi.stubGlobal('window', { ym });

    expect(sendMetrikaGoal(null, 'offer_click')).toBe(false);
    expect(ym).not.toHaveBeenCalled();
    expect(sendMetrikaGoal(12345678, 'offer_click')).toBe(true);
    expect(ym).toHaveBeenCalledTimes(1);
    expect(ym).toHaveBeenCalledWith(12345678, 'reachGoal', 'offer_click');
  });

  it('ignores a missing counter and tolerates a failing tag', () => {
    const ym = vi.fn(() => { throw new Error('Tag failed'); });
    vi.stubGlobal('window', { ym });

    expect(sendMetrikaGoal(null, 'calc_mfo_complete')).toBe(false);
    expect(ym).not.toHaveBeenCalled();
    expect(sendMetrikaGoal(12345678, 'calc_mfo_complete')).toBe(false);
    expect(ym).toHaveBeenCalledTimes(1);
    expect(ym).toHaveBeenCalledWith(12345678, 'reachGoal', 'calc_mfo_complete');
  });

  it('sends an early click once when the counter becomes ready and stops polling after 2.5 seconds', () => {
    vi.useFakeTimers();
    const ym = vi.fn();
    vi.stubGlobal('window', { setTimeout });

    expect(sendMetrikaGoal(87654321, 'offer_click')).toBe(true);
    vi.advanceTimersByTime(600);
    window.ym = ym;
    vi.advanceTimersByTime(3000);
    expect(ym).toHaveBeenCalledTimes(1);
    expect(ym).toHaveBeenCalledWith(87654321, 'reachGoal', 'offer_click');

    delete window.ym;
    expect(sendMetrikaGoal(87654321, 'offer_click')).toBe(true);
    vi.advanceTimersByTime(2500);
    window.ym = ym;
    vi.advanceTimersByTime(1000);
    expect(ym).toHaveBeenCalledTimes(1);
  });
});
