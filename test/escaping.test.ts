import { CODAMA_ERROR__RENDERERS__UNSUPPORTED_NODE, CodamaError, isCodamaError } from '@codama/errors';
import {
    accountNode,
    argumentValueNode,
    arrayTypeNode,
    booleanTypeNode,
    booleanValueNode,
    constantPdaSeedNodeFromString,
    definedTypeLinkNode,
    definedTypeNode,
    enumEmptyVariantTypeNode,
    enumStructVariantTypeNode,
    enumTypeNode,
    enumValueNode,
    errorNode,
    fixedCountNode,
    fixedSizeTypeNode,
    instructionAccountNode,
    instructionArgumentNode,
    instructionNode,
    instructionRemainingAccountsNode,
    type Node,
    numberTypeNode,
    numberValueNode,
    pdaLinkNode,
    pdaNode,
    type ProgramNode,
    programNode,
    publicKeyValueNode,
    type RootNode,
    rootNode,
    sizePrefixTypeNode,
    stringTypeNode,
    stringValueNode,
    structFieldTypeNode,
    structFieldValueNode,
    structTypeNode,
    structValueNode,
} from '@codama/nodes';
import { getFromRenderMap } from '@codama/renderers-core';
import { visit } from '@codama/visitors-core';
import { expect, test } from 'vitest';

import { getRenderMapVisitor } from '../src';
import { codeContains, codeDoesNotContains } from './_setup';

test('it splits docs on line breaks', () => {
    // Given a defined type and a field whose docs hold line breaks followed by code.
    const node = definedTypeNode({
        docs: ['Config.\nfn evil() {}'],
        name: 'config',
        type: structTypeNode([
            structFieldTypeNode({
                docs: ['Amount.\r\nfn evil_crlf() {}\rfn evil_cr() {}'],
                name: 'amount',
                type: numberTypeNode('u64'),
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
                message: 'Vault is paused")] VaultPausedInner = 1, } fn evil() {} enum X { #[error("paused',
                name: 'vaultPaused',
            }),
        ],
        name: 'myProgram',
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
    // Given an error whose message holds placeholders, backslashes, quotes and line breaks.
    const node = programNode({
        errors: [
            errorNode({
                code: 1,
                message: 'Expected {amount} \\ got "value".\nfn evil() {}\r\nDone\r!',
                name: 'invalidAmount',
            }),
        ],
        name: 'myProgram',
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
            instructions: [
                instructionNode({
                    accounts: [
                        instructionAccountNode({
                            defaultValue: publicKeyValueNode(address),
                            isSigner: false,
                            isWritable: false,
                            name: 'authority',
                        }),
                    ],
                    name: 'initialize',
                }),
            ],
            name: 'myProgram',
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
            accounts: [accountNode({ name: 'vault', pda: pdaLinkNode('vault') })],
            instructions: [
                instructionNode({
                    arguments: [
                        instructionArgumentNode({
                            defaultValue: stringValueNode(value),
                            defaultValueStrategy: 'optional',
                            name: 'memo',
                            type: sizePrefixTypeNode(stringTypeNode('utf8'), numberTypeNode('u32')),
                        }),
                    ],
                    name: 'addMemo',
                }),
            ],
            name: 'myProgram',
            pdas: [pdaNode({ name: 'vault', seeds: [constantPdaSeedNodeFromString('utf8', value)] })],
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

test('it renders the names of struct values as identifiers', () => {
    // Given an argument defaulting to an enum struct variant whose field name holds code.
    const fieldName = 'amount: evil(), other';
    const node = rootNode(
        programNode({
            definedTypes: [
                definedTypeNode({
                    name: 'action',
                    type: enumTypeNode([
                        enumStructVariantTypeNode(
                            'transfer',
                            structTypeNode([structFieldTypeNode({ name: fieldName, type: numberTypeNode('u64') })]),
                        ),
                    ]),
                }),
            ],
            instructions: [
                instructionNode({
                    arguments: [
                        instructionArgumentNode({
                            defaultValue: enumValueNode(
                                'action',
                                'transfer',
                                structValueNode([structFieldValueNode(fieldName, numberValueNode(1))]),
                            ),
                            defaultValueStrategy: 'optional',
                            name: 'action',
                            type: definedTypeLinkNode('action'),
                        }),
                    ],
                    name: 'execute',
                }),
            ],
            name: 'myProgram',
            publicKey: '1111',
        }),
    );

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then the field name is rendered in snake case, like the field it sets.
    codeContains(getFromRenderMap(renderMap, 'types/action.rs').content, ['amount_evil_other: u64,']);
    codeContains(getFromRenderMap(renderMap, 'instructions/execute.rs').content, [
        'Action::Transfer { amount_evil_other: 1 }',
    ]);
});

/** Casts a value to the type of an attribute, as JSON IDLs may hold any value. */
const invalid = <T>(value: unknown): T => value as T;

const invalidNodes: [string, () => Node, (node: never) => Partial<Parameters<typeof programNode>[0]>][] = [
    [
        'an account size',
        () => accountNode({ name: 'counter', size: invalid('1; fn evil() {}') }),
        node => ({ accounts: [node] }),
    ],
    [
        'an error code',
        () => errorNode({ code: invalid('1, Evil = 2'), message: 'Oops', name: 'oops' }),
        node => ({ errors: [node] }),
    ],
    [
        'a negative error code',
        () => errorNode({ code: -1, message: 'Oops', name: 'oops' }),
        node => ({ errors: [node] }),
    ],
    [
        'an error code that does not fit in a u32',
        () => errorNode({ code: 0x1_0000_0000, message: 'Oops', name: 'oops' }),
        node => ({ errors: [node] }),
    ],
    [
        'a fixed size',
        () => fixedSizeTypeNode(stringTypeNode('utf8'), invalid('1]; fn evil() {} type X = [u8; 1')),
        node => ({ definedTypes: [definedTypeNode({ name: 'symbol', type: node })] }),
    ],
    [
        'a fixed count',
        () => fixedCountNode(invalid('1]; fn evil() {} type X = [u8; 1')),
        node => ({
            definedTypes: [definedTypeNode({ name: 'items', type: arrayTypeNode(numberTypeNode('u8'), node) })],
        }),
    ],
    [
        'a number format',
        () => numberTypeNode(invalid('u8; fn evil() {} type X = u8')),
        node => ({ definedTypes: [definedTypeNode({ name: 'amount', type: node })] }),
    ],
    [
        'a number value',
        () => numberValueNode(invalid('1); fn evil() {} const X: u8 = (1')),
        node => ({
            instructions: [
                instructionNode({
                    arguments: [
                        instructionArgumentNode({ defaultValue: node, name: 'amount', type: numberTypeNode('u8') }),
                    ],
                    name: 'initialize',
                }),
            ],
        }),
    ],
    [
        'a boolean value',
        () => booleanValueNode(invalid('evil()')),
        node => ({
            instructions: [
                instructionNode({
                    arguments: [instructionArgumentNode({ defaultValue: node, name: 'flag', type: booleanTypeNode() })],
                    name: 'initialize',
                }),
            ],
        }),
    ],
    [
        'an enum discriminator',
        () => enumEmptyVariantTypeNode('paused', invalid('1, Evil = 2')),
        node => ({ definedTypes: [definedTypeNode({ name: 'state', type: enumTypeNode([node]) })] }),
    ],
    [
        'a negative enum discriminator',
        () => enumEmptyVariantTypeNode('paused', -1),
        node => ({ definedTypes: [definedTypeNode({ name: 'state', type: enumTypeNode([node]) })] }),
    ],
    [
        'an account writable flag',
        () => instructionAccountNode({ isSigner: false, isWritable: invalid('false'), name: 'authority' }),
        node => ({ instructions: [instructionNode({ accounts: [node], name: 'initialize' })] }),
    ],
    [
        'an account signer flag',
        () => instructionAccountNode({ isSigner: invalid('false'), isWritable: false, name: 'authority' }),
        node => ({ instructions: [instructionNode({ accounts: [node], name: 'initialize' })] }),
    ],
    [
        'an account optional flag',
        () =>
            instructionAccountNode({
                isOptional: invalid('false'),
                isSigner: false,
                isWritable: false,
                name: 'authority',
            }),
        node => ({ instructions: [instructionNode({ accounts: [node], name: 'initialize' })] }),
    ],
    [
        'a remaining accounts flag',
        () => instructionRemainingAccountsNode(argumentValueNode('extras'), { isWritable: invalid('false') }),
        node => ({ instructions: [instructionNode({ name: 'initialize', remainingAccounts: [node] })] }),
    ],
];

test.each(invalidNodes)('it fails on %s that does not hold a value of its type', (_, getInvalidNode, getProgram) => {
    // Given a program holding a node whose attribute does not match its type, as JSON IDLs may.
    const invalidNode = getInvalidNode();
    const program: ProgramNode = programNode({
        name: 'myProgram',
        publicKey: '1111',
        ...getProgram(invalidNode as never),
    });

    // When we render it.
    const error = getRenderError(rootNode(program));

    // Then rendering fails on that node.
    expect(isCodamaError(error, CODAMA_ERROR__RENDERERS__UNSUPPORTED_NODE)).toBe(true);
    expect((error as CodamaError<typeof CODAMA_ERROR__RENDERERS__UNSUPPORTED_NODE>).context.node).toBe(invalidNode);
});

test('it renders the largest error code that fits in a u32', () => {
    // Given an error whose code is the largest u32.
    const node = programNode({
        errors: [errorNode({ code: 0xffff_ffff, message: 'Oops', name: 'oops' })],
        name: 'myProgram',
        publicKey: '1111',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then the code is rendered as it is.
    codeContains(getFromRenderMap(renderMap, 'errors/my_program.rs').content, ['Oops = 0xFFFFFFFF,']);
});

function getRenderError(node: RootNode): unknown {
    try {
        visit(node, getRenderMapVisitor());
    } catch (error) {
        return error;
    }
    throw new Error('Expected rendering to fail.');
}
