import { CODAMA_ERROR__RENDERERS__UNSUPPORTED_NODE, CodamaError, isCodamaError } from '@codama/errors';
import { getFromRenderMap } from '@codama/fragments';
import {
    accountNode,
    addTypeNodeTransforms,
    arrayTypeNode,
    booleanTypeNode,
    booleanValueNode,
    constantPdaSeedNodeFromString,
    definedTypeLinkNode,
    definedTypeNode,
    enumTypeNode,
    enumValueNode,
    enumVariantTypeNode,
    errorNode,
    fixedCountNode,
    fixedSizeTransformNode,
    floatTypeNode,
    floatValueNode,
    instructionAccountNode,
    instructionNode,
    instructionRemainingAccountsNode,
    integerTypeNode,
    integerValueNode,
    type Node,
    pdaLinkNode,
    pdaNode,
    pluginNode,
    type ProgramNode,
    programNode,
    publicKeyValueNode,
    type RootNode,
    rootNode,
    sizePrefixTransformNode,
    stringTypeNode,
    stringValueNode,
    structFieldTypeNode,
    structFieldValueNode,
    structTypeNode,
    structValueNode,
    textNode,
} from '@codama/nodes';
import { visit } from '@codama/visitors-core';
import { expect, test } from 'vitest';

import { getRenderMapVisitor } from '../src';
import { codeContains, codeDoesNotContains } from './_setup';

test('it splits docs on line breaks', () => {
    // Given a defined type and a field whose docs hold line breaks followed by code.
    const node = definedTypeNode({
        docs: 'Config.\nfn evil() {}',
        identifier: 'config',
        type: structTypeNode([
            structFieldTypeNode({
                docs: textNode({ content: 'Amount.\r\nfn evil_crlf() {}\rfn evil_cr() {}' }),
                identifier: 'amount',
                type: integerTypeNode('u64'),
            }),
        ]),
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then the docs are a doc attribute hidden from doctests, normalising line breaks.
    const content = getFromRenderMap(renderMap, 'types/config.rs').content;
    codeContains(content, [
        '#[cfg_attr(not(doctest), doc = "Config.\\nfn evil() {}")]',
        '#[cfg_attr(not(doctest), doc = "Amount.\\nfn evil_crlf() {}\\nfn evil_cr() {}")]',
    ]);
    codeDoesNotContains(content, [/^\s*fn evil/m, '\r']);
});

test('it renders error messages as format string literals', () => {
    // Given an error whose message tries to end its attribute and write code.
    const node = programNode({
        errors: [
            errorNode({
                code: 6000,
                identifier: 'vaultPaused',
                message: 'Vault is paused")] VaultPausedInner = 1, } fn evil() {} enum X { #[error("paused',
            }),
        ],
        identifier: 'myProgram',
        publicKey: '1111',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then the message is an escaped literal whose braces are not read as placeholders.
    const content = getFromRenderMap(renderMap, 'errors/my_program.rs').content;
    codeContains(content, [
        '#[error("Vault is paused\\")] VaultPausedInner = 1, }} fn evil() {{}} enum X {{ #[error(\\"paused")]\n    VaultPaused = 0x1770,',
        '#[cfg_attr(not(doctest), doc = "6000 - Vault is paused\\")] VaultPausedInner = 1, } fn evil() {} enum X { #[error(\\"paused")]',
    ]);
    codeDoesNotContains(content, ['VaultPausedInner = 1,\n', /^\s*fn evil/m]);
});

test('it renders error messages verbatim', () => {
    // Given an error whose message, as a text node, holds placeholders, backslashes, quotes and line breaks.
    const node = programNode({
        errors: [
            errorNode({
                code: 1,
                identifier: 'invalidAmount',
                message: textNode({ content: 'Expected {amount} \\ got "value".\nfn evil() {}\r\nDone\r!' }),
            }),
        ],
        identifier: 'myProgram',
        publicKey: '1111',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then the message is escaped within its literal and split within its doc comment.
    const content = getFromRenderMap(renderMap, 'errors/my_program.rs').content;
    codeContains(content, [
        '#[error("Expected {{amount}} \\\\ got \\"value\\".\\nfn evil() {{}}\\r\\nDone\\r!")]',
        '#[cfg_attr(not(doctest), doc = "1 - Expected {amount} \\\\ got \\"value\\".\\nfn evil() {}\\nDone\\n!")]',
    ]);
    codeDoesNotContains(content, [/^\s*fn evil/m, '\r']);
});

test('it renders addresses as string literals', () => {
    // Given a program and an account default value whose addresses hold quotes and line breaks.
    const address = 'It"s\nfn evil() {}';
    const node = rootNode(
        programNode({
            identifier: 'myProgram',
            instructions: [
                instructionNode({
                    accounts: [
                        instructionAccountNode({
                            defaultValue: publicKeyValueNode(address),
                            identifier: 'authority',
                            isSigner: false,
                            isWritable: false,
                        }),
                    ],
                    identifier: 'initialize',
                }),
            ],
            publicKey: address,
        }),
    );

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then each address is an escaped string literal, and docs mentioning it are split.
    codeContains(getFromRenderMap(renderMap, 'programs.rs').content, [
        'pub const MY_PROGRAM_ID: Address = address!("It\\"s\\nfn evil() {}");',
    ]);
    const content = getFromRenderMap(renderMap, 'instructions/initialize.rs').content;
    codeContains(content, [
        'self.authority.unwrap_or(solana_address::address!("It\\"s\\nfn evil() {}"))',
        '#[cfg_attr(not(doctest), doc = "`[optional account, default to \'It\\"s\\nfn evil() {}\']`")]',
        '#[cfg_attr(not(doctest), doc = "  0. `[optional]` authority (default to `It\\"s\\nfn evil() {}`)")]',
    ]);
    codeDoesNotContains(content, [/^\s*fn evil/m]);
});

test('it renders string values as string literals', () => {
    // Given a PDA seed and an argument default value holding quotes, backslashes and control characters.
    const value = 'He said "hi" \\ {x}\nfn evil() {}\r\t\0\u001b\u202e';
    const node = rootNode(
        programNode({
            accounts: [accountNode({ identifier: 'vault', pda: pdaLinkNode('vault') })],
            identifier: 'myProgram',
            instructions: [
                instructionNode({
                    data: structTypeNode([
                        structFieldTypeNode({
                            defaultValue: stringValueNode(value),
                            defaultValueStrategy: 'optional',
                            identifier: 'memo',
                            type: addTypeNodeTransforms(stringTypeNode('utf8'), [
                                sizePrefixTransformNode(integerTypeNode('u32')),
                            ]),
                        }),
                    ]),
                    identifier: 'addMemo',
                }),
            ],
            pdas: [pdaNode({ identifier: 'vault', seeds: [constantPdaSeedNodeFromString('utf8', value)] })],
            publicKey: '1111',
        }),
    );

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then each value is a Rust string literal, rather than a JSON one.
    const literal = '"He said \\"hi\\" \\\\ {x}\\nfn evil() {}\\r\\t\\u{0}\\u{1b}\\u{202e}"';
    codeContains(getFromRenderMap(renderMap, 'accounts/vault.rs').content, [
        `pub const PREFIX: &'static [u8] = ${literal}.as_bytes();`,
    ]);
    // And the doc mentioning the default value holds that literal, escaped once more.
    const docLiteral = literal.replace(/[\\"]/g, c => `\\${c}`);
    codeContains(getFromRenderMap(renderMap, 'instructions/add_memo.rs').content, [
        `self.memo.clone().unwrap_or(String::from(${literal}))`,
        `#[cfg_attr(not(doctest), doc = "\`[optional argument, defaults to 'String::from(${docLiteral})']\`")]`,
    ]);
});

test('it renders the identifiers of struct values in snake case', () => {
    // Given an argument defaulting to an enum struct variant whose field identifier holds code, as JSON IDLs may.
    const fieldIdentifier = 'amount: evil(), other';
    const node = rootNode(
        programNode({
            definedTypes: [
                definedTypeNode({
                    identifier: 'action',
                    type: enumTypeNode([
                        enumVariantTypeNode('transfer', {
                            data: structTypeNode([
                                invalid({
                                    ...structFieldTypeNode({ identifier: 'amount', type: integerTypeNode('u64') }),
                                    identifier: fieldIdentifier,
                                }),
                            ]),
                        }),
                    ]),
                }),
            ],
            identifier: 'myProgram',
            instructions: [
                instructionNode({
                    data: structTypeNode([
                        structFieldTypeNode({
                            defaultValue: enumValueNode('action', 'transfer', {
                                value: structValueNode([
                                    invalid({
                                        ...structFieldValueNode('amount', integerValueNode('1')),
                                        identifier: fieldIdentifier,
                                    }),
                                ]),
                            }),
                            defaultValueStrategy: 'optional',
                            identifier: 'action',
                            type: definedTypeLinkNode('action'),
                        }),
                    ]),
                    identifier: 'execute',
                }),
            ],
            publicKey: '1111',
        }),
    );

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then the field identifier is rendered in snake case, like the field it sets.
    codeContains(getFromRenderMap(renderMap, 'types/action.rs').content, ['amount_evil_other: u64,']);
    codeContains(getFromRenderMap(renderMap, 'instructions/execute.rs').content, [
        'Action::Transfer { amount_evil_other: 1 }',
    ]);
});

/** Casts a value to the type of an attribute, as JSON IDLs may hold any value. */
const invalid = <T>(value: unknown): T => value as T;

/** An instruction whose single data field defaults to the given value. */
const instructionWithDefault = (defaultValue: Node, type: Node) =>
    instructionNode({
        data: structTypeNode([
            structFieldTypeNode({
                defaultValue: invalid(defaultValue),
                identifier: 'value',
                type: invalid(type),
            }),
        ]),
        identifier: 'initialize',
    });

const invalidNodes: [string, () => Node, (node: never) => Partial<Parameters<typeof programNode>[0]>][] = [
    [
        'an account size',
        () => accountNode({ identifier: 'counter', size: invalid('1; fn evil() {}') }),
        node => ({ accounts: [node] }),
    ],
    [
        'an error code',
        () => errorNode({ code: invalid('1, Evil = 2'), identifier: 'oops', message: 'Oops' }),
        node => ({ errors: [node] }),
    ],
    [
        'a negative error code',
        () => errorNode({ code: -1, identifier: 'oops', message: 'Oops' }),
        node => ({ errors: [node] }),
    ],
    [
        'an error code that does not fit in a u32',
        () => errorNode({ code: 0x1_0000_0000, identifier: 'oops', message: 'Oops' }),
        node => ({ errors: [node] }),
    ],
    [
        'a fixed size',
        () => fixedSizeTransformNode(invalid('1]; fn evil() {} type X = [u8; 1')),
        node => ({
            definedTypes: [
                definedTypeNode({ identifier: 'symbol', type: addTypeNodeTransforms(stringTypeNode('utf8'), [node]) }),
            ],
        }),
    ],
    [
        'a fixed count',
        () => fixedCountNode(invalid('1]; fn evil() {} type X = [u8; 1')),
        node => ({
            definedTypes: [definedTypeNode({ identifier: 'items', type: arrayTypeNode(integerTypeNode('u8'), node) })],
        }),
    ],
    [
        'an integer format',
        () => integerTypeNode(invalid('u8; fn evil() {} type X = u8')),
        node => ({ definedTypes: [definedTypeNode({ identifier: 'amount', type: node })] }),
    ],
    [
        'a float format',
        () => floatTypeNode(invalid('f64; fn evil() {} type X = f64')),
        node => ({ definedTypes: [definedTypeNode({ identifier: 'rate', type: node })] }),
    ],
    [
        'an integer value',
        () => invalid<Node>({ ...integerValueNode('0'), value: '1); fn evil() {} const X: u8 = (1' }),
        node => ({ instructions: [instructionWithDefault(node, integerTypeNode('u8'))] }),
    ],
    [
        'a float value',
        () => invalid<Node>({ ...floatValueNode('0'), value: '1.0); fn evil() {} const X: f64 = (1.0' }),
        node => ({ instructions: [instructionWithDefault(node, floatTypeNode('f64'))] }),
    ],
    [
        'a boolean value',
        () => booleanValueNode(invalid('evil()')),
        node => ({ instructions: [instructionWithDefault(node, booleanTypeNode())] }),
    ],
    [
        'an enum discriminator',
        () => enumVariantTypeNode('paused', { discriminator: invalid('1, Evil = 2') }),
        node => ({ definedTypes: [definedTypeNode({ identifier: 'state', type: enumTypeNode([node]) })] }),
    ],
    [
        'a negative enum discriminator',
        () => enumVariantTypeNode('paused', { discriminator: -1 }),
        node => ({ definedTypes: [definedTypeNode({ identifier: 'state', type: enumTypeNode([node]) })] }),
    ],
    [
        'an account writable flag',
        () => instructionAccountNode({ identifier: 'authority', isSigner: false, isWritable: invalid('false') }),
        node => ({ instructions: [instructionNode({ accounts: [node], identifier: 'initialize' })] }),
    ],
    [
        'an account signer flag',
        () => instructionAccountNode({ identifier: 'authority', isSigner: invalid('false'), isWritable: false }),
        node => ({ instructions: [instructionNode({ accounts: [node], identifier: 'initialize' })] }),
    ],
    [
        'an account optional flag',
        () =>
            instructionAccountNode({
                identifier: 'authority',
                isOptional: invalid('false'),
                isSigner: false,
                isWritable: false,
            }),
        node => ({ instructions: [instructionNode({ accounts: [node], identifier: 'initialize' })] }),
    ],
    [
        'a remaining accounts flag',
        () => instructionRemainingAccountsNode('extras', { isWritable: invalid('false') }),
        node => ({ instructions: [instructionNode({ identifier: 'initialize', remainingAccounts: [node] })] }),
    ],
];

test.each(invalidNodes)('it fails on %s that does not hold a value of its type', (_, getInvalidNode, getProgram) => {
    // Given a program holding a node whose attribute does not match its type, as JSON IDLs may.
    const invalidNode = getInvalidNode();
    const program: ProgramNode = programNode({
        identifier: 'myProgram',
        publicKey: '1111',
        ...getProgram(invalidNode as never),
    });

    // When we render it.
    const error = getRenderError(rootNode(program));

    // Then rendering fails on that node.
    expect(isCodamaError(error, CODAMA_ERROR__RENDERERS__UNSUPPORTED_NODE)).toBe(true);
    const { path } = (error as CodamaError<typeof CODAMA_ERROR__RENDERERS__UNSUPPORTED_NODE>).context;
    expect(path[path.length - 1]).toBe(invalidNode);
});

test('it renders the largest error code that fits in a u32', () => {
    // Given an error whose code is the largest u32.
    const node = programNode({
        errors: [errorNode({ code: 0xffff_ffff, identifier: 'oops', message: 'Oops' })],
        identifier: 'myProgram',
        publicKey: '1111',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then the code is rendered as it is.
    codeContains(getFromRenderMap(renderMap, 'errors/my_program.rs').content, ['Oops = 0xFFFFFFFF,']);
});

test('it leaves the payloads of plugins alone', () => {
    // Given a plugin whose payload holds a node-like object with an invalid size.
    const node = rootNode(
        programNode({
            identifier: 'myProgram',
            instructions: [
                instructionNode({
                    identifier: 'initialize',
                    plugins: [
                        pluginNode('acme.metadata', { kind: 'fixedSizeTransformNode', size: 'not ours to validate' }),
                    ],
                }),
            ],
            publicKey: '1111',
        }),
    );

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then it renders, since that payload is opaque to this renderer.
    expect(renderMap.has('instructions/initialize.rs')).toBe(true);
});

function getRenderError(node: RootNode): unknown {
    try {
        visit(node, getRenderMapVisitor());
    } catch (error) {
        return error;
    }
    throw new Error('Expected rendering to fail.');
}
