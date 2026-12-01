import { describe, expect, it } from 'vitest';

import { displayTopicName } from '@/lib/courses/topic-name';

describe('displayTopicName', () => {
  it('spells well-known technologies saved in lower case the usual way', () => {
    // The production tags on 2026-12-02.
    expect(['html', 'css', 'javascript', 'reactjs'].map(displayTopicName)).toEqual(['HTML', 'CSS', 'JavaScript', 'React']);
  });

  it("keeps a name an admin already capitalized, and any name it does not know", () => {
    expect(displayTopicName('ReactJS')).toBe('ReactJS');
    expect(displayTopicName('UX/UI')).toBe('UX/UI');
    expect(displayTopicName('เว็บพื้นฐาน')).toBe('เว็บพื้นฐาน');
    expect(displayTopicName('  css  ')).toBe('CSS');
  });
});
