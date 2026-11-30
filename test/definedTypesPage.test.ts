import { getFromRenderMap } from '@codama/fragments';
import {
    definedTypeNode,
    enumTypeNode,
    enumVariantTypeNode,
    integerTypeNode,
    programNode,
    sizePrefixTransformNode,
    stringTypeNode,
    structFieldTypeNode,
    structTypeNode,
    tupleTypeNode,
} from '@codama/nodes';
import { visit } from '@codama/visitors-core';
import { expect, test } from 'vitest';

import { getRenderMapVisitor } from '../src';
import { codeContains, codeDoesNotContains } from './_setup';

test('it renders a prefix string on a defined type', () => {
    // Given the following program with 1 defined type using a prefixed size string.
    const node = programNode({
        definedTypes: [
            definedTypeNode({
                identifier: 'blob',
                type: structTypeNode([
                    structFieldTypeNode({
                        identifier: 'contentType',
                        type: stringTypeNode('utf8', { transforms: [sizePrefixTransformNode(integerTypeNode('u8'))] }),
                    }),
                ]),
            }),
        ],
        identifier: 'splToken',
        publicKey: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then we expect the following use and identifier to be rendered.
    codeContains(getFromRenderMap(renderMap, 'types/blob.rs').content, [
        `use spl_collections::U8PrefixedStr;`,
        `content_type: U8PrefixedStr,`,
    ]);
});

test('it renders a scalar enum with Copy derive', () => {
    // Given the following program with 1 defined type using a prefixed size string.
    const node = programNode({
        definedTypes: [
            definedTypeNode({
                identifier: 'tag',
                type: enumTypeNode([enumVariantTypeNode('Uninitialized'), enumVariantTypeNode('Account')]),
            }),
        ],
        identifier: 'splToken',
        publicKey: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then we expect the following use and identifier to be rendered.
    codeContains(getFromRenderMap(renderMap, 'types/tag.rs').content, [`#[derive(`, `Copy`, `pub enum Tag`]);
});

test('it renders a non-scalar enum without Copy derive', () => {
    // Given the following program with 1 defined type using a prefixed size string.
    const node = programNode({
        definedTypes: [
            definedTypeNode({
                identifier: 'tagWithStruct',
                type: enumTypeNode([
                    enumVariantTypeNode('Uninitialized'),
                    enumVariantTypeNode('Account', {
                        data: structTypeNode([
                            structFieldTypeNode({
                                identifier: 'contentType',
                                type: stringTypeNode('utf8', {
                                    transforms: [sizePrefixTransformNode(integerTypeNode('u8'))],
                                }),
                            }),
                        ]),
                    }),
                ]),
            }),
        ],
        identifier: 'splToken',
        publicKey: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then we expect the following use and identifier to be rendered.
    codeContains(getFromRenderMap(renderMap, 'types/tag_with_struct.rs').content, [
        `#[derive(`,
        `pub enum TagWithStruct`,
    ]);
    // And we expect the Copy derive to be missing.
    codeDoesNotContains(getFromRenderMap(renderMap, 'types/tag_with_struct.rs').content, `Copy`);
});

test('it renders scalar enum variants with their custom discriminators', () => {
    // Given a scalar enum whose variants carry custom discriminators.
    const node = programNode({
        definedTypes: [
            definedTypeNode({
                identifier: 'direction',
                type: enumTypeNode([
                    enumVariantTypeNode('up'),
                    enumVariantTypeNode('down', { discriminator: 3 }),
                    enumVariantTypeNode('left', { discriminator: 5 }),
                ]),
            }),
        ],
        identifier: 'splToken',
        publicKey: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then every variant gets an explicit value, with omitted ones falling back to their position.
    codeContains(getFromRenderMap(renderMap, 'types/direction.rs').content, [
        '#[repr(u8)]',
        '#[borsh(use_discriminant = true)]',
        'pub enum Direction',
        'Up = 0,',
        'Down = 3,',
        'Left = 5,',
    ]);
});

test('it renders data enum variants with their custom discriminators', () => {
    // Given a data enum whose variants carry custom discriminators.
    const node = programNode({
        definedTypes: [
            definedTypeNode({
                identifier: 'command',
                type: enumTypeNode([
                    enumVariantTypeNode('quit'),
                    enumVariantTypeNode('write', { data: tupleTypeNode([integerTypeNode('u32')]), discriminator: 3 }),
                    enumVariantTypeNode('move', {
                        data: structTypeNode([structFieldTypeNode({ identifier: 'x', type: integerTypeNode('u32') })]),
                        discriminator: 5,
                    }),
                ]),
            }),
        ],
        identifier: 'splToken',
        publicKey: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then the explicit values follow the variant payloads.
    codeContains(getFromRenderMap(renderMap, 'types/command.rs').content, [
        '#[repr(u8)]',
        '#[borsh(use_discriminant = true)]',
        'Quit = 0,',
        'Write(u32) = 3,',
        '} = 5,',
    ]);
});

test('it rejects custom discriminators on enums that are not u8-sized', () => {
    // Given a u16-sized enum with a custom discriminator.
    const node = programNode({
        definedTypes: [
            definedTypeNode({
                identifier: 'direction',
                type: enumTypeNode([enumVariantTypeNode('up', { discriminator: 300 }), enumVariantTypeNode('down')], {
                    size: integerTypeNode('u16'),
                }),
            }),
        ],
        identifier: 'splToken',
        publicKey: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    });

    // Then rendering it throws, since Borsh only supports u8 discriminants.
    expect(() => visit(node, getRenderMapVisitor())).toThrow(/u8-sized/);
});

test('it renders enums without custom discriminators as before', () => {
    // Given a scalar enum without custom discriminators.
    const node = programNode({
        definedTypes: [
            definedTypeNode({
                identifier: 'direction',
                type: enumTypeNode([enumVariantTypeNode('up'), enumVariantTypeNode('down')]),
            }),
        ],
        identifier: 'splToken',
        publicKey: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then no attributes or explicit values are added.
    codeContains(getFromRenderMap(renderMap, 'types/direction.rs').content, ['Up,', 'Down,']);
    codeDoesNotContains(getFromRenderMap(renderMap, 'types/direction.rs').content, [
        'use_discriminant',
        '#[repr(u8)]',
        '= 0,',
    ]);
});

test('it rejects custom discriminators that do not fit in a u8', () => {
    // Given a u8-sized enum with a discriminator above 255.
    const node = programNode({
        definedTypes: [
            definedTypeNode({
                identifier: 'direction',
                type: enumTypeNode([enumVariantTypeNode('up'), enumVariantTypeNode('down', { discriminator: 256 })]),
            }),
        ],
        identifier: 'splToken',
        publicKey: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    });

    // Then rendering it throws, since the discriminator cannot be encoded.
    expect(() => visit(node, getRenderMapVisitor())).toThrow('Enum discriminator 256 does not fit in a u8');
});
