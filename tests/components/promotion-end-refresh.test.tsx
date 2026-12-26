// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import PromotionEndRefresh from '@/components/promotion/PromotionEndRefresh';
import { waitMs } from '../fixtures/silent-server';

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const END = '2026-12-31T16:59:59.000Z';
const MINUTE = 60_000;

beforeEach(() => { vi.clearAllMocks(); vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); document.body.innerHTML = ''; });

it('leaves the page alone while the promotion runs', async () => {
  vi.setSystemTime(new Date(Date.parse(END) - 60 * MINUTE));
  render(<PromotionEndRefresh endsAt={END} />);
  await waitMs(59 * MINUTE);

  expect(router.refresh).not.toHaveBeenCalled();
});

it('asks for the page again once the promotion ends in front of the visitor', async () => {
  vi.setSystemTime(new Date(Date.parse(END) - 5_000));
  render(<PromotionEndRefresh endsAt={END} />);
  await waitMs(5_000);
  expect(router.refresh).not.toHaveBeenCalled();
  await waitMs(5_000);

  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it('keeps asking past the 15 minutes a page may stay cached, then stops', async () => {
  vi.setSystemTime(new Date(Date.parse(END) + MINUTE));
  render(<PromotionEndRefresh endsAt={END} />);
  await waitMs(15 * MINUTE);
  const triesInCacheTime = router.refresh.mock.calls.length;
  await waitMs(5 * MINUTE);
  const allTries = router.refresh.mock.calls.length;
  await waitMs(600 * MINUTE);

  expect(allTries).toBeGreaterThan(triesInCacheTime);
  expect(allTries).toBeLessThanOrEqual(8);
  expect(router.refresh).toHaveBeenCalledTimes(allTries);
});

it('stops once the new page no longer shows the promotion', async () => {
  vi.setSystemTime(new Date(Date.parse(END) + MINUTE));
  const view = render(<PromotionEndRefresh endsAt={END} />);
  await waitMs(5_000);
  view.unmount();
  await waitMs(30 * MINUTE);

  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it('does not take an open checkout away from a buyer', async () => {
  vi.setSystemTime(new Date(Date.parse(END) + MINUTE));
  const dialog = document.body.appendChild(document.createElement('div'));
  dialog.setAttribute('role', 'dialog');
  render(<PromotionEndRefresh endsAt={END} />);
  await waitMs(5_000);
  expect(router.refresh).not.toHaveBeenCalled();

  dialog.remove();
  await waitMs(10_000);
  expect(router.refresh).toHaveBeenCalledTimes(1);
});
