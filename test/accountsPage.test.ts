import { getFromRenderMap } from '@codama/fragments';
import {
    accountNode,
    bytesTypeNode,
    constantPdaSeedNode,
    constantPdaSeedNodeFromString,
    fieldDiscriminatorNode,
    fixedSizeTransformNode,
    integerTypeNode,
    integerValueNode,
    pdaLinkNode,
    pdaNode,
    programNode,
    publicKeyTypeNode,
    variablePdaSeedNode,
} from '@codama/nodes';
import { visit } from '@codama/visitors-core';
import { test } from 'vitest';

import { getRenderMapVisitor } from '../src';
import { codeContains, codeDoesNotContains } from './_setup';

test('it renders a byte array seed used on an account', () => {
    // Given the following program with 1 account and 1 pda with a byte array as seeds.
    const node = programNode({
        accounts: [
            accountNode({
                identifier: 'testAccount',
                pda: pdaLinkNode('testPda'),
            }),
        ],
        identifier: 'splToken',
        pdas: [
            // Byte array seeds.
            pdaNode({
                identifier: 'testPda',
                seeds: [
                    variablePdaSeedNode('byteArraySeed', bytesTypeNode({ transforms: [fixedSizeTransformNode(32)] })),
                ],
            }),
        ],
        publicKey: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then we expect the following identifier and reference to the byte array
    // as a parameters to be rendered.
    codeContains(getFromRenderMap(renderMap, 'accounts/test_account.rs').content, [
        `byte_array_seed: [u8; 32],`,
        `&byte_array_seed,`,
    ]);
});

test('it renders a numeric seed as little-endian bytes', () => {
    // Given the following program with 1 account and 1 pda with a numeric seed.
    const node = programNode({
        accounts: [
            accountNode({
                identifier: 'testAccount',
                pda: pdaLinkNode('testPda'),
            }),
        ],
        identifier: 'splToken',
        pdas: [
            // Numeric (u64) seed.
            pdaNode({
                identifier: 'testPda',
                seeds: [variablePdaSeedNode('nonce', integerTypeNode('u64'))],
            }),
        ],
        publicKey: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then the seed is encoded via its little-endian bytes, matching how the
    // program derives the address, not via its decimal string.
    codeContains(getFromRenderMap(renderMap, 'accounts/test_account.rs').content, [
        `nonce: u64,`,
        `&nonce.to_le_bytes(),`,
    ]);
    codeDoesNotContains(getFromRenderMap(renderMap, 'accounts/test_account.rs').content, [
        `nonce.to_string().as_ref(),`,
    ]);
});

test('it renders an empty array of seeds for seedless PDAs', () => {
    // Given the following program with 1 account and 1 pda with empty seeds.
    const node = programNode({
        accounts: [
            accountNode({
                discriminators: [],
                identifier: 'testAccount',
                pda: pdaLinkNode('testPda'),
            }),
        ],
        identifier: 'splToken',
        pdas: [
            // Empty array seeds.
            pdaNode({ identifier: 'testPda', seeds: [] }),
        ],
        publicKey: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then we expect the following identifier and reference to the byte array
    // as a parameters to be rendered.
    codeContains(getFromRenderMap(renderMap, 'accounts/test_account.rs').content, [/pub fn find_pda\(/, /&\[\s*\]/]);
});

test('it renders constant PDA seeds as prefix consts', () => {
    // Given the following PDA node attached to an account.
    const node = programNode({
        accounts: [accountNode({ discriminators: [], identifier: 'testAccount', pda: pdaLinkNode('testPda') })],
        identifier: 'myProgram',
        pdas: [
            pdaNode({
                identifier: 'testPda',
                seeds: [
                    constantPdaSeedNodeFromString('utf8', 'myPrefix'),
                    variablePdaSeedNode('myAccount', publicKeyTypeNode()),
                    constantPdaSeedNode(integerTypeNode('u64'), integerValueNode('42')),
                ],
            }),
        ],
        publicKey: '1111',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then we expect the following const helpers for constant seeds.
    codeContains(getFromRenderMap(renderMap, 'accounts/test_account.rs').content, [
        '///   0. `TestAccount::PREFIX.0`',
        '///   1. my_account (`Address`)',
        '///   2. `TestAccount::PREFIX.1`',
        /pub const PREFIX: \(\s*&'static \[u8\],\s*&'static \[u8\],\s*\) = \(\s*"myPrefix"\.as_bytes\(\),\s*42\.as_bytes\(\),\s*\)/,
    ]);
});

test('it renders anchor traits impl', () => {
    // Given the following account.
    const node = programNode({
        accounts: [
            accountNode({
                discriminators: [fieldDiscriminatorNode('discriminator')],
                identifier: 'testAccount',
                pda: pdaLinkNode('testPda'),
            }),
        ],
        identifier: 'myProgram',
        publicKey: '1111',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then we expect the following Anchor traits impl.
    codeContains(getFromRenderMap(renderMap, 'accounts/test_account.rs').content, [
        '#[cfg(feature = "anchor")]',
        'impl anchor_lang::AccountDeserialize for TestAccount',
        'impl anchor_lang::AccountSerialize for TestAccount {}',
        'impl anchor_lang::Owner for TestAccount',
    ]);
});

test('it renders fetch functions', () => {
    // Given the following account.
    const node = programNode({
        accounts: [
            accountNode({
                discriminators: [fieldDiscriminatorNode('discriminator')],
                identifier: 'testAccount',
                pda: pdaLinkNode('testPda'),
            }),
        ],
        identifier: 'myProgram',
        publicKey: '1111',
    });

    // When we render it.
    const renderMap = visit(node, getRenderMapVisitor());

    // Then we expect the following fetch functions to be rendered.
    const content = getFromRenderMap(renderMap, 'accounts/test_account.rs').content;
    codeContains(content, [
        'pub fn fetch_test_account',
        'pub fn fetch_maybe_test_account',
        'pub fn fetch_all_test_account',
        'pub fn fetch_all_maybe_test_account',
        'rpc.get_account_with_commitment(address, rpc.commitment())',
        'match fetch_maybe_test_account(rpc, address)?',
        'rpc.get_multiple_accounts(addresses)',
    ]);
    codeDoesNotContains(content, [
        'fetch_all_test_account(rpc, &[*address])',
        'fetch_all_maybe_test_account(rpc, &[*address])',
    ]);
});

test('it renders account without anchor traits', () => {
    // Given the following account.
    const node = programNode({
        accounts: [
            accountNode({
                discriminators: [fieldDiscriminatorNode('discriminator')],
                identifier: 'testAccount',
                pda: pdaLinkNode('testPda'),
            }),
        ],
        identifier: 'myProgram',
        publicKey: '1111',
    });

    // When we render it with anchor traits disabled.
    const renderMap = visit(node, getRenderMapVisitor({ anchorTraits: false }));

    // Then we do not expect Anchor traits.
    codeDoesNotContains(getFromRenderMap(renderMap, 'accounts/test_account.rs').content, [
        '#[cfg(feature = "anchor")]',
        '#[cfg(feature = "anchor-idl-build")]',
    ]);
});
