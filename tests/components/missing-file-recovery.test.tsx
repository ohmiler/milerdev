// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import AppError from '@/app/error';
import { isMissingPageFile } from '@/lib/runtime/missing-page-file';

const CHUNK = `${window.location.origin}/_next/static/chunks/gone.js`;
const FINE = `${window.location.origin}/_next/static/chunks/fine.js`;
const missing = () => new TypeError(`Failed to fetch dynamically imported module: ${CHUNK}`);

const reload = vi.fn();
const fetchMock = vi.fn();
/** What the browser remembers for a file, and what the server says now. */
let remembered: Record<string, number>;

beforeEach(() => {
  remembered = { [CHUNK]: 404 };
  sessionStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
    if (init.cache === 'reload') remembered[url] = 200;
    return { ok: (remembered[url] ?? 200) === 200 };
  });
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('location', { ...window.location, origin: window.location.origin, reload });
  vi.stubGlobal('performance', { ...performance, now: () => 0, getEntriesByType: () => [{ name: FINE }, { name: 'https://example.com/_next/static/other.js' }] });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  reload.mockReset();
  fetchMock.mockReset();
});

describe('a page whose files were replaced by a deploy', () => {
  it.each([
    ['Chrome', new TypeError(`Failed to fetch dynamically imported module: ${CHUNK}`)],
    ['Firefox', new TypeError(`error loading dynamically imported module: ${CHUNK}`)],
    ['Safari', new TypeError('Importing a module script failed.')],
    ['webpack', Object.assign(new Error('Loading chunk 12 failed.'), { name: 'ChunkLoadError' })],
  ])('is recognised in %s', (_browser, error) => {
    expect(isMissingPageFile(error)).toBe(true);
  });

  it('is not confused with an ordinary error', () => {
    expect(isMissingPageFile(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isMissingPageFile(new TypeError('Failed to fetch'))).toBe(false);
    expect(isMissingPageFile(undefined)).toBe(false);
  });

  it('replaces the remembered "not found" and then loads itself again, without showing an error', async () => {
    render(<AppError error={missing()} retry={vi.fn()} />);

    expect(screen.getByRole('status').textContent).toContain('กำลังโหลดหน้าเวอร์ชันล่าสุด');
    expect(screen.queryByRole('heading', { name: 'เกิดข้อผิดพลาด' })).toBeNull();
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(remembered[CHUNK]).toBe(200);
    // Files that are fine are not downloaded again, and other sites are never asked.
    const fetchedFresh = fetchMock.mock.calls.filter(([, init]) => init.cache === 'reload').map(([url]) => url);
    expect(fetchedFresh).toEqual([CHUNK]);
    expect(new Set(fetchMock.mock.calls.map(([url]) => url))).toEqual(new Set([CHUNK, FINE]));
  });

  it('shows the error screen instead of reloading again and again', async () => {
    render(<AppError error={missing()} retry={vi.fn()} />);
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    cleanup();

    const retry = vi.fn();
    render(<AppError error={missing()} retry={retry} />);
    expect(screen.getByRole('heading', { name: 'เกิดข้อผิดพลาด' })).toBeTruthy();
    await act(async () => {});
    expect(reload).toHaveBeenCalledTimes(1);

    // Rendering again would ask for the same missing file, so the button loads the page.
    fireEvent.click(screen.getByRole('button', { name: 'ลองใหม่อีกครั้ง' }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(2));
    expect(retry).not.toHaveBeenCalled();
  });

  it('leaves an offline visitor on the error screen', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<AppError error={missing()} retry={vi.fn()} />);

    expect(screen.getByRole('heading', { name: 'เกิดข้อผิดพลาด' })).toBeTruthy();
    await act(async () => {});
    expect(reload).not.toHaveBeenCalled();
  });
});

it('an ordinary error never reloads the page by itself', async () => {
  const retry = vi.fn();
  render(<AppError error={new Error('boom')} retry={retry} />);
  await act(async () => {});
  expect(reload).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'ลองใหม่อีกครั้ง' }));
  expect(retry).toHaveBeenCalledTimes(1);
  expect(fetchMock).not.toHaveBeenCalled();
});
