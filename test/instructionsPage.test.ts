import { getFromRenderMap } from '@codama/fragments';
import {
    injectedValueNode,
    instructionNode,
    integerTypeNode,
    programNode,
    rootNode,
    stringTypeNode,
    structFieldTypeNode,
    structTypeNode,
} from '@codama/nodes';
import { visit } from '@codama/visitors-core';
import { test } from 'vitest';

import { getRenderMapVisitor } from '../src';
import { codeContains } from './_setup';

test('it renders a public instruction data struct', () => {
    // Given the following program with 1 instruction.
    const node = programNode({
        identifier: 'splToken',
        instructions: [instructionNode({ identifier: 'mintTokens' })],
        publicKey: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then we expect the following pub struct.
    codeContains(getFromRenderMap(renderMap, 'instructions/mint_tokens.rs').content, [
        `pub struct MintTokensInstructionData`,
        `pub fn new(`,
    ]);
});

test('it renders an instruction with a remainder str', () => {
    // Given the following program with 1 instruction.
    const node = programNode({
        identifier: 'splToken',
        instructions: [
            instructionNode({
                data: structTypeNode([
                    structFieldTypeNode({
                        identifier: 'memo',
                        type: stringTypeNode('utf8'),
                    }),
                ]),
                identifier: 'addMemo',
            }),
        ],
        publicKey: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then we expect the following pub struct.
    codeContains(getFromRenderMap(renderMap, 'instructions/add_memo.rs').content, [
        `use spl_collections::TrailingStr`,
        `pub memo: TrailingStr`,
    ]);
});

test('it renders a default impl for instruction data struct', () => {
    // Given the following program with 1 instruction.
    const node = programNode({
        identifier: 'splToken',
        instructions: [instructionNode({ identifier: 'mintTokens' })],
        publicKey: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then we expect the following Default trait to be implemented.
    codeContains(getFromRenderMap(renderMap, 'instructions/mint_tokens.rs').content, [
        `impl Default for MintTokensInstructionData`,
        `fn default(`,
    ]);
});

test('it treats injected default values as having no default', () => {
    // Given an instruction whose bump argument defaults to a value injected from the instruction context,
    // as `codama upgrade` produces for v1 defaults such as `accountBumpValueNode`.
    const node = rootNode(
        programNode({
            identifier: 'addressLookupTable',
            instructions: [
                instructionNode({
                    data: structTypeNode([
                        structFieldTypeNode({
                            defaultValue: injectedValueNode({ key: 'bump' }),
                            identifier: 'bump',
                            type: integerTypeNode('u8'),
                        }),
                    ]),
                    identifier: 'createLookupTable',
                }),
            ],
            publicKey: 'AddressLookupTab1e1111111111111111111111111',
        }),
    );

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then the bump is a required argument.
    codeContains(getFromRenderMap(renderMap, 'instructions/create_lookup_table.rs').content, 'pub bump: u8');
});
