import { CODAMA_ERROR__RENDERERS__UNSUPPORTED_NODE, CODAMA_ERROR__VERSION_MISMATCH, CodamaError } from '@codama/errors';
import { getFromRenderMap } from '@codama/fragments';
import {
    accountNode,
    CODAMA_VERSION,
    definedTypeLinkNode,
    definedTypeNode,
    enumTypeNode,
    enumVariantTypeNode,
    instructionNode,
    integerTypeNode,
    programNode,
    rootNode,
    structFieldTypeNode,
    structTypeNode,
    textNode,
} from '@codama/nodes';
import { visit } from '@codama/visitors-core';
import { expect, test } from 'vitest';

import { getRenderMapVisitor } from '../src';
import { codeContains, codeDoesNotContains } from './_setup';

test('it rejects root nodes of another major version', () => {
    // Given a root node of the Codama v1 standard.
    const node = {
        ...rootNode(programNode({ identifier: 'myProgram', publicKey: '1111' })),
        version: '1.3.0' as const,
    };

    // Then rendering it fails with a version mismatch.
    expect(() => visit(node as never, getRenderMapVisitor())).toThrow(
        new CodamaError(CODAMA_ERROR__VERSION_MISMATCH, { codamaVersion: CODAMA_VERSION, rootVersion: '1.3.0' }),
    );
});

test('it rejects instruction data that links to a defined type', () => {
    // Given an instruction whose data links to a defined type.
    const data = definedTypeLinkNode('transferArgs');
    const instruction = instructionNode({ data, identifier: 'transfer' });
    const node = rootNode(programNode({ identifier: 'myProgram', instructions: [instruction], publicKey: '1111' }));

    // Then rendering it fails, since only struct data is supported.
    expect(() => visit(node, getRenderMapVisitor())).toThrow(
        new CodamaError(CODAMA_ERROR__RENDERERS__UNSUPPORTED_NODE, { path: [instruction, data] }),
    );
});

test('it renders names, docs and enum variant data of the Codama v2 standard', () => {
    // Given a snake_case enum, documented with a text node, whose variant holds a bare integer.
    const node = rootNode(
        programNode({
            definedTypes: [
                definedTypeNode({
                    docs: textNode({ content: 'The amount to send.\nIn lamports.' }),
                    identifier: 'payment_amount',
                    type: enumTypeNode([
                        enumVariantTypeNode('none'),
                        enumVariantTypeNode('exact', { data: integerTypeNode('u64') }),
                    ]),
                }),
            ],
            identifier: 'myProgram',
            publicKey: '1111',
        }),
    );

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then names are cased, docs keep their lines and the bare data becomes a tuple variant.
    codeContains(getFromRenderMap(renderMap, 'types/payment_amount.rs').content, [
        '#[cfg_attr(not(doctest), doc = "The amount to send.\\nIn lamports.")]',
        'pub enum PaymentAmount',
        'None,',
        'Exact(u64),',
    ]);
});

test('it rejects account data that is not a struct', () => {
    // Given an account whose data links to a defined type.
    const data = definedTypeLinkNode('counterData');
    const account = accountNode({ data, identifier: 'counter' });
    const node = rootNode(programNode({ accounts: [account], identifier: 'myProgram', publicKey: '1111' }));

    // Then rendering it fails, since only struct data is supported.
    expect(() => visit(node, getRenderMapVisitor())).toThrow(
        new CodamaError(CODAMA_ERROR__RENDERERS__UNSUPPORTED_NODE, { path: [account, data] }),
    );
});

test('it matches link overrides by identifier exactly', () => {
    // Given an account referencing a PascalCase defined type, as Anchor IDLs produce.
    const node = rootNode(
        programNode({
            accounts: [
                accountNode({
                    data: structTypeNode([
                        structFieldTypeNode({ identifier: 'value', type: definedTypeLinkNode('Counter') }),
                    ]),
                    identifier: 'store',
                }),
            ],
            identifier: 'myProgram',
            publicKey: '1111',
        }),
    );
    const render = (definedTypes: Record<string, string>) =>
        getFromRenderMap(visit(node, getRenderMapVisitor({ linkOverrides: { definedTypes } })), 'accounts/store.rs')
            .content;

    // Then a key matching the identifier applies, whereas a key with another casing does not.
    codeContains(render({ Counter: 'hooked' }), 'use crate::hooked::Counter;');
    codeDoesNotContains(render({ counter: 'hooked' }), 'crate::hooked');
});

test('it sorts exported modules by identifier', () => {
    // Given instructions that are not declared in alphabetical order.
    const node = rootNode(
        programNode({
            identifier: 'myProgram',
            instructions: [instructionNode({ identifier: 'withdraw' }), instructionNode({ identifier: 'deposit' })],
            publicKey: '1111',
        }),
    );

    // When we render them without formatting.
    const content = getFromRenderMap(visit(node, getRenderMapVisitor()), 'instructions/mod.rs').content;

    // Then their modules are listed alphabetically.
    expect(content.indexOf('r#deposit')).toBeLessThan(content.indexOf('r#withdraw'));
});
