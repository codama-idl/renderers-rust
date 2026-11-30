import { getFromRenderMap } from '@codama/fragments';
import { errorNode, programNode } from '@codama/nodes';
import { visit } from '@codama/visitors-core';
import { test } from 'vitest';

import { getRenderMapVisitor } from '../src';
import { codeContains } from './_setup';

test('it renders codes for errors', () => {
    // Given the following program with 2 errors.
    const node = programNode({
        errors: [
            errorNode({
                code: 6000,
                identifier: 'InvalidInstruction',
                message: 'Invalid instruction',
            }),
            errorNode({
                code: 7000,
                identifier: 'InvalidProgram',
                message: 'Invalid program',
            }),
        ],
        identifier: 'splToken',
        publicKey: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then we expect the following errors with codes.
    codeContains(getFromRenderMap(renderMap, 'errors/spl_token.rs').content, [
        `InvalidInstruction = 0x1770,`,
        `InvalidProgram = 0x1B58,`,
    ]);
});
