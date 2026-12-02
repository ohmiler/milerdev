// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/ui/Toast', () => ({ showToast: vi.fn() }));

import TagSelector from '@/components/admin/TagSelector';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json' },
});

describe('Admin inline TagSelector', () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => cleanup());

  it('toggles existing tags and creates + auto-selects a new tag inline', async () => {
    const onChange = vi.fn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/admin/tags' && (!init?.method || init.method === 'GET')) {
        return json({ tags: [{ id: 't-react', name: 'React', slug: 'react', courseCount: 2 }] });
      }
      if (url === '/api/admin/tags' && init?.method === 'POST') {
        return json({ tag: { id: 't-next', name: 'Next.js', slug: 'nextjs' } }, 200);
      }
      throw new Error(`unexpected ${url}`);
    });

    render(<TagSelector selectedTagIds={[]} onChange={onChange} />);

    const reactBtn = await screen.findByRole('button', { name: 'React' });
    fireEvent.click(reactBtn);
    expect(onChange).toHaveBeenCalledWith(['t-react']);

    fireEvent.change(screen.getByLabelText('ชื่อแท็กใหม่'), { target: { value: 'Next.js' } });
    fireEvent.click(screen.getByRole('button', { name: 'เพิ่มแท็ก' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Next.js' })).toBeTruthy());
    expect(onChange).toHaveBeenCalledWith(['t-next']);
  });
});
