import { expect, test } from 'vitest';

import { getDocLines, getFormatStringLiteral, getStringLiteral, rustDocblock } from '../../src/utils';

test('it splits docs on every kind of line break', () => {
    // Given docs holding LF, CRLF and CR line breaks, and a trailing line break.
    const docs = ['One\nTwo\r\nThree\rFour\n', 'Five'];

    // When we get their lines.
    const lines = getDocLines(docs);

    // Then each line is a separate item.
    expect(lines).toStrictEqual(['One', 'Two', 'Three', 'Four', 'Five']);
});

test('it renders docblocks with one doc comment per line', () => {
    // Given docs holding a line break followed by code.
    const docs = ['Hello\nfn evil() {}'];

    // When we render them as a docblock.
    const docblock = rustDocblock(docs);

    // Then the code is commented out.
    expect(docblock).toBe('/// Hello\n/// fn evil() {}\n');
});

test.each([
    ['plain text', 'Hello', '"Hello"'],
    ['quotes', 'Say "hi"', '"Say \\"hi\\""'],
    ['backslashes', 'a\\b', '"a\\\\b"'],
    ['line breaks and tabs', 'a\nb\r\tc', '"a\\nb\\r\\tc"'],
    ['other control characters', '\0\u001b\u007f', '"\\u{0}\\u{1b}\\u{7f}"'],
    ['bidirectional overrides', '\u202eabc', '"\\u{202e}abc"'],
    ['line separators', '\u2028', '"\\u{2028}"'],
    ['other characters as they are', "It's {fine} 🎉", '"It\'s {fine} 🎉"'],
])('it renders %s within Rust string literals', (_, value, expected) => {
    // Given a string, when we render it as a Rust string literal, then it is escaped as Rust expects.
    expect(getStringLiteral(value)).toBe(expected);
});

test('it doubles braces within Rust format string literals', () => {
    // Given a message holding braces, when we render it as a format string, then its braces are doubled.
    expect(getFormatStringLiteral('Expected {amount}, got {{}} "x"')).toBe(
        '"Expected {{amount}}, got {{{{}}}} \\"x\\""',
    );
});
