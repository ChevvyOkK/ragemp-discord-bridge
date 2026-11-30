import { describe, expect, it } from 'vitest';
import {
  isCodeFormat,
  LINK_TEXT,
  linkCommand,
  unlinkCommand,
} from '../../../src/modules/links/links.view.js';

describe('isCodeFormat', () => {
  it.each(['123456', '000000'])('accepts %s', (input) => expect(isCodeFormat(input)).toBe(true));
  it.each(['12345', '1234567', 'abcdef', '12 456', ''])('rejects "%s"', (input) =>
    expect(isCodeFormat(input)).toBe(false),
  );
});

describe('commands', () => {
  it('requires a 6-character code for /link and nothing for /unlink', () => {
    const option = linkCommand.toJSON().options?.[0];
    expect(option).toMatchObject({ name: 'code', required: true, min_length: 6, max_length: 6 });
    expect(unlinkCommand.toJSON().options ?? []).toEqual([]);
  });

  it('has a message for every outcome', () => {
    expect(Object.values(LINK_TEXT).every((text) => text.length > 0)).toBe(true);
  });
});
