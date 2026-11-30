import { CODAMA_ERROR__UNEXPECTED_NODE_KIND, CodamaError } from '@codama/errors';
import { AccountLinkNode, DefinedTypeLinkNode, InstructionLinkNode, PdaLinkNode, ProgramLinkNode } from '@codama/nodes';

export type LinkOverrides = {
    accounts?: Record<string, string>;
    definedTypes?: Record<string, string>;
    instructions?: Record<string, string>;
    pdas?: Record<string, string>;
    programs?: Record<string, string>;
};

type OverridableNodes = AccountLinkNode | DefinedTypeLinkNode | InstructionLinkNode | PdaLinkNode | ProgramLinkNode;

export type GetImportFromFunction = (node: OverridableNodes, fallback?: string) => string;

export function getImportFromFactory(overrides: LinkOverrides): GetImportFromFunction {
    // Keys must match node identifiers exactly.
    const linkOverrides = {
        accounts: overrides.accounts ?? {},
        definedTypes: overrides.definedTypes ?? {},
        instructions: overrides.instructions ?? {},
        pdas: overrides.pdas ?? {},
        programs: overrides.programs ?? {},
    };

    return (node: OverridableNodes) => {
        const kind = node.kind;
        switch (kind) {
            case 'accountLinkNode':
                return linkOverrides.accounts[node.identifier] ?? 'generatedAccounts';
            case 'definedTypeLinkNode':
                return linkOverrides.definedTypes[node.identifier] ?? 'generatedTypes';
            case 'instructionLinkNode':
                return linkOverrides.instructions[node.identifier] ?? 'generatedInstructions';
            case 'pdaLinkNode':
                return linkOverrides.pdas[node.identifier] ?? 'generatedAccounts';
            case 'programLinkNode':
                return linkOverrides.programs[node.identifier] ?? 'generatedPrograms';
            default:
                throw new CodamaError(CODAMA_ERROR__UNEXPECTED_NODE_KIND, {
                    expectedKinds: [
                        'AccountLinkNode',
                        'DefinedTypeLinkNode',
                        'InstructionLinkNode',
                        'PdaLinkNode',
                        'ProgramLinkNode',
                    ],
                    kind: kind satisfies never,
                    node,
                });
        }
    };
}
