import { CODAMA_ERROR__RENDERERS__UNSUPPORTED_NODE, CodamaError } from '@codama/errors';
import type { Node, NodeKind } from '@codama/nodes';

type AttributeRule = (value: unknown) => boolean;

const isNonNegativeInteger: AttributeRule = value => Number.isSafeInteger(value) && (value as number) >= 0;
const isU32: AttributeRule = value => isNonNegativeInteger(value) && (value as number) <= 0xffff_ffff;
const isNumber: AttributeRule = value => typeof value === 'number' && Number.isFinite(value);
const isBoolean: AttributeRule = value => typeof value === 'boolean';
const isBooleanOrEither: AttributeRule = value => typeof value === 'boolean' || value === 'either';
const isOneOf =
    (...values: string[]): AttributeRule =>
    value =>
        typeof value === 'string' && values.includes(value);

const NUMBER_FORMATS = ['f32', 'f64', 'i8', 'i16', 'i32', 'i64', 'i128', 'shortU16', 'u8', 'u16', 'u32', 'u64', 'u128'];

/**
 * The attributes of nodes that are written into generated code as they are, e.g. numbers
 * and number formats, along with the values they may hold. Strings written into generated
 * code, such as docs, messages and addresses, are escaped where they are rendered instead,
 * and identifiers go through casing helpers that only keep letters and digits.
 * Account flags are validated too: they only drive conditions, but a string such as
 * `"false"` would otherwise be read as true.
 */
const ATTRIBUTE_RULES: Partial<Record<NodeKind, Record<string, AttributeRule>>> = {
    accountNode: { size: isNonNegativeInteger },
    booleanValueNode: { boolean: isBoolean },
    enumEmptyVariantTypeNode: { discriminator: isNonNegativeInteger },
    enumStructVariantTypeNode: { discriminator: isNonNegativeInteger },
    enumTupleVariantTypeNode: { discriminator: isNonNegativeInteger },
    errorNode: { code: isU32 },
    fixedCountNode: { value: isNonNegativeInteger },
    fixedSizeTypeNode: { size: isNonNegativeInteger },
    instructionAccountNode: { isOptional: isBoolean, isSigner: isBooleanOrEither, isWritable: isBoolean },
    instructionRemainingAccountsNode: { isOptional: isBoolean, isSigner: isBooleanOrEither, isWritable: isBoolean },
    numberTypeNode: { format: isOneOf(...NUMBER_FORMATS) },
    numberValueNode: { number: isNumber },
};

/**
 * Asserts that the attributes of a tree written into generated code as they are hold the
 * values their types allow, e.g. that a size is an integer rather than an arbitrary string.
 *
 * IDLs are loaded from JSON without validation, so their attributes may hold any value
 * regardless of their types. Rendering them as they are could produce code that does not
 * compile or, worse, code that was not described by the IDL.
 *
 * @param node - The root of the tree to validate, e.g. a root node.
 * @throws `CODAMA_ERROR__RENDERERS__UNSUPPORTED_NODE` with the first node holding an invalid attribute.
 *
 * @example
 * ```ts
 * assertValidRenderedAttributes(root);
 * ```
 */
export function assertValidRenderedAttributes(node: Node): void {
    const rules = ATTRIBUTE_RULES[node.kind] ?? {};
    Object.entries(rules).forEach(([key, rule]) => {
        const value = (node as unknown as Record<string, unknown>)[key];
        if (value !== undefined && value !== null && !rule(value)) {
            throw new CodamaError(CODAMA_ERROR__RENDERERS__UNSUPPORTED_NODE, { kind: node.kind, node });
        }
    });
    Object.values(node).forEach(value => {
        const children: unknown[] = Array.isArray(value) ? value : [value];
        children.filter(isNodeObject).forEach(assertValidRenderedAttributes);
    });
}

function isNodeObject(value: unknown): value is Node {
    return typeof value === 'object' && value !== null && typeof (value as { kind?: unknown }).kind === 'string';
}
