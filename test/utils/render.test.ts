import { textNode } from '@codama/nodes';
import { expect, test } from 'vitest';

import { getDocAttribute, getDocLines, getFormatStringLiteral, getStringLiteral, rustDocblock } from '../../src/utils';

test('it splits docs on every kind of line break', () => {
    // Given docs holding LF, CRLF and CR line breaks.
    const docs = textNode({ content: 'One\nTwo\r\nThree\rFour' });

    // When we get their lines.
    const lines = getDocLines(docs);

    // Then each line is a separate item.
    expect(lines).toStrictEqual(['One', 'Two', 'Three', 'Four']);
});

test('it renders docblocks as doc attributes hidden from doctests', () => {
    // Given docs holding a line break followed by code, and a code block.
    const docs = textNode({ content: 'Hello\nfn evil() {}\n```\nevil();\n```' });

    // When we render them as a docblock.
    const docblock = rustDocblock(docs);

    // Then they are a single escaped doc attribute that rustdoc does not collect doctests from.
    expect(docblock).toBe('#[cfg_attr(not(doctest), doc = "Hello\\nfn evil() {}\\n```\\nevil();\\n```")]\n');
});

test('it renders doc lines as doc attributes, keeping blank lines', () => {
    // Given doc lines holding a blank line and a line break.
    const lines = ['Hello', '', 'World\r\nAgain'];

    // When we render them as a doc attribute.
    const attribute = getDocAttribute(lines);

    // Then every line is kept and line breaks are normalised.
    expect(attribute).toBe('#[cfg_attr(not(doctest), doc = "Hello\\n\\nWorld\\nAgain")]');
});

test('it renders nothing for empty docs', () => {
    // Given no docs, when we render them as a doc attribute, then nothing is rendered.
    expect(getDocAttribute([])).toBe('');
    expect(rustDocblock(undefined)).toBe('');
});

test.each([
    ['plain text', 'Hello', '"Hello"'],
    ['quotes', 'Say "hi"', '"Say \\"hi\\""'],
    ['backslashes', 'a\\b', '"a\\\\b"'],
    ['line breaks and tabs', 'a\nb\r\tc', '"a\\nb\\r\\tc"'],
    ['other control characters', '\0\u001b\u007f', '"\\u{0}\\u{1b}\\u{7f}"'],
    ['bidirectional overrides', '\u202eabc', '"\\u{202e}abc"'],
    ['line separators', '\u2028', '"\\u{2028}"'],
    ['lone surrogates', 'a\uD800b\uDFFF', '"a\\u{d800}b\\u{dfff}"'],
    ['surrogate pairs as they are', '😀', '"😀"'],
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
