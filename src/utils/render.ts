import { dirname as pathDirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { camelCase, DocsInput, kebabCase, parseDocs, pascalCase, snakeCase, titleCase } from '@codama/nodes';
import nunjucks, { ConfigureOptions as NunJucksOptions } from 'nunjucks';

export function rustDocblock(docs: DocsInput | undefined): string {
    const attribute = getDocAttribute(docs);
    return attribute ? `${attribute}\n` : '';
}

/**
 * Renders documentation from the IDL as a `doc` attribute that rustdoc does not collect
 * doctests from, or an empty string when there is nothing to document.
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
export function getDocAttribute(docs: DocsInput | undefined): string {
    const lines = getDocLines(docs);
    if (lines.length <= 0) return '';
    return `#[cfg_attr(not(doctest), doc = ${getStringLiteral(lines.join('\n'))})]`;
}

/**
 * The lines of the given documentation, splitting items on line breaks. Carriage returns
 * are line breaks too, so that every kind of line break renders the same.
 *
 * @example
 * ```ts
 * getDocLines(['Hello\nWorld']); // ['Hello', 'World']
 * ```
 */
export function getDocLines(docs: DocsInput | undefined): string[] {
    return parseDocs(docs).flatMap(doc => doc.replace(/(\r\n|\r|\n)$/, '').split(/\r\n|\r|\n/));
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
    env.addFilter('docAttribute', getDocAttribute);
    env.addFilter('stringLiteral', getStringLiteral);
    env.addFilter('formatStringLiteral', getFormatStringLiteral);
    // Returns whether or not the provided traits are implemented on the type.
    env.addFilter('hasTrait', (traits: string, ...traitNames: string[]) => {
        if (typeof traits !== 'string') return false;
        return traitNames.some(traitName => traits.includes(traitName));
    });
    return env.render(template, context);
};
