import { CODAMA_ERROR__RENDERERS__UNSUPPORTED_NODE, CODAMA_ERROR__VERSION_MISMATCH, CodamaError } from '@codama/errors';
import { getFromRenderMap } from '@codama/fragments';
import {
    CODAMA_VERSION,
    definedTypeLinkNode,
    definedTypeNode,
    enumTypeNode,
    enumVariantTypeNode,
    instructionNode,
    integerTypeNode,
    programNode,
    rootNode,
    textNode,
} from '@codama/nodes';
import { visit } from '@codama/visitors-core';
import { expect, test } from 'vitest';

import { getRenderMapVisitor } from '../src';
import { codeContains } from './_setup';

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

    // Then names are cased, docs are split into lines and the bare data becomes a tuple variant.
    codeContains(getFromRenderMap(renderMap, 'types/payment_amount.rs').content, [
        '/// The amount to send.\n/// In lamports.',
        'pub enum PaymentAmount',
        'None,',
        'Exact(u64),',
    ]);
});
