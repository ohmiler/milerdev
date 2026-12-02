import { describe, expect, it } from 'vitest';

import { normalizeImageUrl } from '@/lib/url';

describe('admin media input normalization', () => {
  it.each([
    ['https://cdn.example.com/course.jpg', 'https://cdn.example.com/course.jpg'],
    ['/uploads/course.jpg', '/uploads/course.jpg'],
    ['cdn.example.com/course.jpg', 'https://cdn.example.com/course.jpg'],
    ['//cdn.example.com/course.jpg', 'https://cdn.example.com/course.jpg'],
  ])('normalizes image URL %s', (value, expected) => {
    expect(normalizeImageUrl(value)).toBe(expected);
  });

  it.each(['', 'not a url', 'javascript:alert(1)', 'data:image/png;base64,abc'])(
    'rejects unsafe or invalid image URL %s',
    (value) => {
      expect(normalizeImageUrl(value)).toBeNull();
    },
  );
});
