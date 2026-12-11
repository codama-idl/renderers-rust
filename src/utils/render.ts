import { dirname as pathDirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { camelCase, kebabCase, pascalCase, snakeCase, titleCase } from '@codama/fragments/casing';
import { getTextNodeContent, TextNode } from '@codama/nodes';
import nunjucks, { ConfigureOptions as NunJucksOptions } from 'nunjucks';

/**
 * Splits docs, e.g. the `docs` of a node, into lines. Carriage returns are line breaks too,
 * so that every kind of line break renders the same.
 *
 * @example
 * ```ts
 * getDocLines('Hello\r\nWorld'); // ['Hello', 'World']
 * ```
 */
export function getDocLines(docs: TextNode | string | undefined): string[] {
    const content = docs ? getTextNodeContent(docs) : '';
    return content ? content.split(/\r\n|\r|\n/) : [];
}

/**
 * Renders documentation from the IDL as a `doc` attribute that rustdoc does not collect
 * doctests from, or an empty string when there is nothing to document. Docs may be given
 * as a text node, a string, or the lines returned by {@link getDocLines}.
 *
 * Docs come from the IDL, so code blocks within them must not run as doctests when the
 * crate holding the generated client is tested. The attribute is still applied when
 * building documentation, so docs remain visible to `cargo doc` and editors.
 *
 * @example
 * ```ts
 * getDocAttribute(['Hello', 'World']); // #[cfg_attr(not(doctest), doc = "Hello\nWorld")]
 * ```
 */
export function getDocAttribute(docs: TextNode | string | readonly string[] | undefined): string {
    const lines = isDocLines(docs) ? docs.flatMap(line => line.split(/\r\n|\r|\n/)) : getDocLines(docs);
    if (lines.length <= 0) return '';
    return `#[cfg_attr(not(doctest), doc = ${getStringLiteral(lines.join('\n'))})]`;
}

function isDocLines(docs: TextNode | string | readonly string[] | undefined): docs is readonly string[] {
    return Array.isArray(docs);
}

export function rustDocblock(docs: TextNode | string | undefined): string {
    const attribute = getDocAttribute(docs);
    return attribute ? `${attribute}\n` : '';
}

/**
 * Renders a string as a Rust string literal, escaping quotes, backslashes and control
 * characters, so that values from the IDL, e.g. addresses, cannot end the literal.
 *
 * Unlike `JSON.stringify`, characters are escaped as Rust expects them, e.g. `\u{1b}`
 * rather than `\u001b`. Format characters, such as bidirectional overrides, are escaped
 * too, since Rust rejects some of them within literals.
 *
 * Lone surrogates have no Rust representation, so they are escaped as `\u{d800}`-style
 * escapes that the Rust compiler rejects, rather than being silently replaced.
 *
 * @example
 * ```ts
 * getStringLiteral('Say "hi"'); // "Say \"hi\""
 * ```
 */
export function getStringLiteral(value: string): string {
    const escaped = value.replace(/[\\"]|[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, char => {
        switch (char) {
            case '\\':
            case '"':
                return `\\${char}`;
            case '\n':
                return '\\n';
            case '\r':
                return '\\r';
            case '\t':
                return '\\t';
            default:
                return `\\u{${char.codePointAt(0)!.toString(16)}}`;
        }
    });
    return `"${escaped}"`;
}

/**
 * Renders a string as a Rust format string literal, e.g. the message of a `thiserror`
 * error, doubling braces so that they are not read as placeholders.
 *
 * @example
 * ```ts
 * getFormatStringLiteral('Expected {amount}'); // "Expected {{amount}}"
 * ```
 */
export function getFormatStringLiteral(value: string): string {
    return getStringLiteral(value.replace(/[{}]/g, brace => brace + brace));
}

export const render = (template: string, context?: object, options?: NunJucksOptions): string => {
    // @ts-expect-error import.meta will be used in the right environment.
    const dirname = __ESM__ ? pathDirname(fileURLToPath(import.meta.url)) : __dirname;
    const templates = __TEST__ ? join(dirname, '..', '..', 'public', 'templates') : join(dirname, 'templates'); // Path to templates from bundled output file.
    const env = nunjucks.configure(templates, { autoescape: false, trimBlocks: true, ...options });
    env.addFilter('pascalCase', pascalCase);
    env.addFilter('camelCase', camelCase);
    env.addFilter('snakeCase', snakeCase);
    env.addFilter('kebabCase', kebabCase);
    env.addFilter('titleCase', titleCase);
    env.addFilter('rustDocblock', rustDocblock);
    env.addFilter('docLines', getDocLines);
    env.addFilter('docAttribute', getDocAttribute);
    env.addFilter('text', (value: TextNode | string) => getTextNodeContent(value));
    env.addFilter('stringLiteral', getStringLiteral);
    env.addFilter('formatStringLiteral', getFormatStringLiteral);
    // Returns whether or not the provided traits are implemented on the type.
    env.addFilter('hasTrait', (traits: string, ...traitNames: string[]) => {
        if (typeof traits !== 'string') return false;
        return traitNames.some(traitName => traits.includes(traitName));
    });
    return env.render(template, context);
};
