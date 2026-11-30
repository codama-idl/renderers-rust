import { CODAMA_ERROR__RENDERERS__UNSUPPORTED_NODE, CodamaError } from '@codama/errors';
import { pascalCase, snakeCase } from '@codama/fragments/casing';
import {
    AccountNode,
    arrayTypeNode,
    CountNode,
    DefinedTypeNode,
    definedTypeNode,
    fixedCountNode,
    InstructionNode,
    IntegerTypeNode,
    integerTypeNode,
    isNode,
    prefixedCountNode,
    REGISTERED_TYPE_NODE_KINDS,
    remainderCountNode,
    tupleTypeNode,
    TypeNode,
} from '@codama/nodes';
import { extendVisitor, mergeVisitor, pipe, visit } from '@codama/visitors-core';

import { ImportMap } from './ImportMap';
import {
    GetImportFromFunction,
    getSerdeFieldAttribute,
    GetTraitsFromNodeFunction,
    rustDocblock,
    TraitOptions,
} from './utils';

export type TypeManifest = {
    imports: ImportMap;
    nestedStructs: string[];
    type: string;
};

export function getTypeManifestVisitor(options: {
    getImportFrom: GetImportFromFunction;
    getTraitsFromNode: GetTraitsFromNodeFunction;
    nestedStruct?: boolean;
    parentName?: string | null;
    traitOptions?: TraitOptions;
}) {
    const { getImportFrom, getTraitsFromNode, traitOptions } = options;
    let parentName: string | null = options.parentName ?? null;
    let nestedStruct: boolean = options.nestedStruct ?? false;
    let inlineStruct: boolean = false;
    let parentNode: AccountNode | DefinedTypeNode | InstructionNode | null = null;

    return pipe(
        mergeVisitor(
            (): TypeManifest => ({ imports: new ImportMap(), nestedStructs: [], type: '' }),
            (_, values) => ({
                ...mergeManifests(values),
                type: values.map(v => v.type).join('\n'),
            }),
            { keys: [...REGISTERED_TYPE_NODE_KINDS, 'definedTypeLinkNode', 'definedTypeNode', 'accountNode'] },
        ),
        v =>
            extendVisitor(v, {
                visitAccount(account, { self }) {
                    parentName = pascalCase(account.identifier);
                    parentNode = account;
                    const manifest = visit(account.data, self);
                    const traits = getTraitsFromNode(account);
                    manifest.imports.mergeWith(traits.imports);
                    parentName = null;
                    parentNode = null;
                    return {
                        ...manifest,
                        type: traits.render + manifest.type,
                    };
                },

                visitArrayType(arrayType, { self }) {
                    const childManifest = visit(arrayType.item, self);

                    if (isNode(arrayType.count, 'fixedCountNode')) {
                        return {
                            ...childManifest,
                            type: `[${childManifest.type}; ${arrayType.count.value}]`,
                        };
                    }

                    if (isNode(arrayType.count, 'remainderCountNode')) {
                        childManifest.imports.add('spl_collections::TrailingVec');
                        return {
                            ...childManifest,
                            type: `TrailingVec<${childManifest.type}>`,
                        };
                    }

                    if (!isNode(arrayType.count, 'prefixedCountNode')) {
                        // TODO: Add to the Rust validator.
                        throw new Error('Array size not supported by Borsh');
                    }

                    const prefix = arrayType.count.prefix;
                    if (prefix.endian !== 'be') {
                        switch (prefix.format) {
                            case 'u32':
                                return {
                                    ...childManifest,
                                    type: `Vec<${childManifest.type}>`,
                                };
                            case 'u8':
                            case 'u16':
                            case 'u64': {
                                const prefixFormat = prefix.format.toUpperCase();
                                childManifest.imports.add(`spl_collections::${prefixFormat}PrefixedVec`);
                                return {
                                    ...childManifest,
                                    type: `${prefixFormat}PrefixedVec<${childManifest.type}>`,
                                };
                            }
                            case 'shortU16': {
                                childManifest.imports.add('solana_short_vec::ShortVec');
                                return {
                                    ...childManifest,
                                    type: `ShortVec<${childManifest.type}>`,
                                };
                            }
                            default:
                                throw new Error(`Array prefix not supported: ${prefix.format}`);
                        }
                    }

                    // TODO: Add to the Rust validator.
                    throw new Error('Array size not supported by Borsh');
                },

                visitBooleanType(booleanType) {
                    if (booleanType.size.format === 'u8' && booleanType.size.endian !== 'be') {
                        return {
                            imports: new ImportMap(),
                            nestedStructs: [],
                            type: 'bool',
                        };
                    }

                    // TODO: Add to the Rust validator.
                    throw new Error('Bool size not supported by Borsh');
                },

                visitBytesType(bytesType, { self }) {
                    const size = getSize(bytesType);
                    let arraySize: CountNode = remainderCountNode();
                    if (typeof size === 'number') {
                        arraySize = fixedCountNode(size);
                    } else if (size) {
                        arraySize = prefixedCountNode(size);
                    }
                    const arrayType = arrayTypeNode(integerTypeNode('u8'), arraySize);
                    return visit(arrayType, self);
                },

                visitDateTimeType(dateTimeType, { self }) {
                    return visit(dateTimeType.number, self);
                },

                visitDefinedType(definedType, { self }) {
                    parentName = pascalCase(definedType.identifier);
                    parentNode = definedType;
                    const manifest = visit(definedType.type, self);
                    const traits = getTraitsFromNode(definedType);
                    manifest.imports.mergeWith(traits.imports);
                    parentName = null;
                    parentNode = null;

                    const renderedType = isNode(definedType.type, ['enumTypeNode', 'structTypeNode'])
                        ? manifest.type
                        : `pub type ${pascalCase(definedType.identifier)} = ${manifest.type};`;

                    return { ...manifest, type: `${traits.render}${renderedType}` };
                },

                visitDefinedTypeLink(node) {
                    const pascalCaseDefinedType = pascalCase(node.identifier);
                    const importFrom = getImportFrom(node);
                    return {
                        imports: new ImportMap().add(`${importFrom}::${pascalCaseDefinedType}`),
                        nestedStructs: [],
                        type: pascalCaseDefinedType,
                    };
                },

                visitDurationType(durationType, { self }) {
                    return visit(durationType.number, self);
                },

                visitEnumType(enumType, { self }) {
                    const originalParentName = parentName;
                    if (!originalParentName) {
                        // TODO: Add to the Rust validator.
                        throw new Error('Enum type must have a parent name.');
                    }

                    const variantNodes = enumType.variants ?? [];
                    const variants = variantNodes.map(variant => visit(variant, self));
                    const mergedManifest = mergeManifests(variants);

                    // Variants without a custom discriminator keep their position, which is
                    // what Borsh writes by default, so nothing changes unless one is set.
                    const hasCustomDiscriminators = variantNodes.some(variant => variant.discriminator !== undefined);
                    if (!hasCustomDiscriminators) {
                        const variantNames = variants.map(variant => variant.type).join('\n');
                        return {
                            ...mergedManifest,
                            type: `pub enum ${pascalCase(originalParentName)} {\n${variantNames}\n}`,
                        };
                    }

                    if (enumType.size.format !== 'u8') {
                        // TODO: Add to the Rust validator.
                        throw new Error('Custom enum discriminators are only supported by Borsh on u8-sized enums');
                    }

                    const outOfRange = variantNodes.find(v => v.discriminator !== undefined && v.discriminator > 0xff);
                    if (outOfRange) {
                        // TODO: Add to the Rust validator.
                        throw new Error(`Enum discriminator ${outOfRange.discriminator} does not fit in a u8`);
                    }

                    // Borsh only honors explicit discriminants with `use_discriminant`, and Rust
                    // only allows them on data-carrying enums under an explicit `repr`.
                    const variantNames = variants
                        .map((variant, index) => {
                            const discriminator = variantNodes[index].discriminator ?? index;
                            return variant.type.replace(/,$/, ` = ${discriminator},`);
                        })
                        .join('\n');
                    return {
                        ...mergedManifest,
                        type: `#[repr(u8)]\n#[borsh(use_discriminant = true)]\npub enum ${pascalCase(originalParentName)} {\n${variantNames}\n}`,
                    };
                },

                visitEnumVariantType(enumVariantType, { self }) {
                    const name = pascalCase(enumVariantType.identifier);
                    const data = enumVariantType.data;
                    if (!data) {
                        return {
                            imports: new ImportMap(),
                            nestedStructs: [],
                            type: `${name},`,
                        };
                    }

                    const originalParentName = parentName;

                    if (!originalParentName) {
                        throw new Error('Enum struct variant type must have a parent name.');
                    }

                    if (isNode(data, 'structTypeNode')) {
                        inlineStruct = true;
                        parentName = pascalCase(originalParentName) + name;
                        const typeManifest = visit(data, self);
                        inlineStruct = false;
                        parentName = originalParentName;

                        return {
                            ...typeManifest,
                            type: `${name} ${typeManifest.type},`,
                        };
                    }

                    // Any data other than a struct or a tuple is rendered as a tuple of one item.
                    parentName = pascalCase(originalParentName) + name;
                    const childManifest = visit(isNode(data, 'tupleTypeNode') ? data : tupleTypeNode([data]), self);
                    parentName = originalParentName;

                    let derive = '';
                    if (parentNode && childManifest.type === '(Address)') {
                        derive = getSerdeFieldAttribute(
                            'serde_with::As::<serde_with::DisplayFromStr>',
                            parentNode,
                            traitOptions,
                        );
                    } else if (parentNode && childManifest.type === '(Vec<Address>)') {
                        derive = getSerdeFieldAttribute(
                            'serde_with::As::<Vec<serde_with::DisplayFromStr>>',
                            parentNode,
                            traitOptions,
                        );
                    }

                    return {
                        ...childManifest,
                        type: `${derive}${name}${childManifest.type},`,
                    };
                },

                visitFixedPointType(fixedPointType, { self }) {
                    return visit(fixedPointType.number, self);
                },

                visitFloatType(floatType) {
                    if (floatType.endian === 'be') {
                        // TODO: Add to the Rust validator.
                        throw new Error('Number endianness not supported by Borsh');
                    }

                    return {
                        imports: new ImportMap(),
                        nestedStructs: [],
                        type: floatType.format,
                    };
                },

                visitIntegerType(integerType) {
                    if (integerType.endian === 'be') {
                        // TODO: Add to the Rust validator.
                        throw new Error('Number endianness not supported by Borsh');
                    }

                    if (integerType.format === 'shortU16') {
                        return {
                            imports: new ImportMap().add('solana_short_vec::ShortU16'),
                            nestedStructs: [],
                            type: 'ShortU16',
                        };
                    }

                    return {
                        imports: new ImportMap(),
                        nestedStructs: [],
                        type: integerType.format,
                    };
                },

                visitMapType(mapType, { self }) {
                    const key = visit(mapType.key, self);
                    const value = visit(mapType.value, self);
                    const mergedManifest = mergeManifests([key, value]);
                    mergedManifest.imports.add('std::collections::HashMap');
                    return {
                        ...mergedManifest,
                        type: `HashMap<${key.type}, ${value.type}>`,
                    };
                },

                visitOptionType(optionType, { self }) {
                    const childManifest = visit(optionType.item, self);

                    if (optionType.prefix.format === 'u8' && optionType.prefix.endian !== 'be') {
                        return {
                            ...childManifest,
                            type: `Option<${childManifest.type}>`,
                        };
                    }

                    // TODO: Add to the Rust validator.
                    throw new Error('Option size not supported by Borsh');
                },

                visitPublicKeyType() {
                    return {
                        imports: new ImportMap().add('solana_address::Address'),
                        nestedStructs: [],
                        type: 'Address',
                    };
                },

                visitRemainderOptionType(node) {
                    throw new CodamaError(CODAMA_ERROR__RENDERERS__UNSUPPORTED_NODE, { path: [node] });
                },

                visitSetType(setType, { self }) {
                    const childManifest = visit(setType.item, self);
                    childManifest.imports.add('std::collections::HashSet');
                    return {
                        ...childManifest,
                        type: `HashSet<${childManifest.type}>`,
                    };
                },

                visitStringType(stringType) {
                    const size = getSize(stringType);
                    if (!size) {
                        return {
                            imports: new ImportMap().add(`spl_collections::TrailingStr`),
                            nestedStructs: [],
                            type: `TrailingStr`,
                        };
                    }

                    if (typeof size === 'number') {
                        return {
                            imports: new ImportMap(),
                            nestedStructs: [],
                            type: `[u8; ${size}]`,
                        };
                    }

                    if (size.endian !== 'be') {
                        switch (size.format) {
                            case 'u32':
                                return {
                                    imports: new ImportMap(),
                                    nestedStructs: [],
                                    type: 'String',
                                };
                            case 'u8':
                            case 'u16':
                            case 'u64': {
                                const prefix = size.format.toUpperCase();
                                return {
                                    imports: new ImportMap().add(`spl_collections::${prefix}PrefixedStr`),
                                    nestedStructs: [],
                                    type: `${prefix}PrefixedStr`,
                                };
                            }
                            default:
                                throw new Error(`'String size not supported: ${size.format}`);
                        }
                    }

                    // TODO: Add to the Rust validator.
                    throw new Error('String size not supported by Borsh');
                },

                visitStructFieldType(structFieldType, { self }) {
                    const originalParentName = parentName;
                    const originalInlineStruct = inlineStruct;
                    const originalNestedStruct = nestedStruct;

                    if (!originalParentName) {
                        throw new Error('Struct field type must have a parent name.');
                    }

                    parentName = pascalCase(originalParentName) + pascalCase(structFieldType.identifier);
                    nestedStruct = true;
                    inlineStruct = false;

                    const fieldManifest = visit(structFieldType.type, self);

                    parentName = originalParentName;
                    inlineStruct = originalInlineStruct;
                    nestedStruct = originalNestedStruct;

                    const fieldName = snakeCase(structFieldType.identifier);
                    const docblock = rustDocblock(structFieldType.docs);
                    const resolvedNestedType = structFieldType.type;
                    const fieldSize = getSize(structFieldType.type);

                    let derive = '';
                    if (parentNode) {
                        if (fieldManifest.type === 'Address') {
                            derive = getSerdeFieldAttribute(
                                'serde_with::As::<serde_with::DisplayFromStr>',
                                parentNode,
                                traitOptions,
                            );
                        } else if (fieldManifest.type === 'Vec<Address>') {
                            derive = getSerdeFieldAttribute(
                                'serde_with::As::<Vec<serde_with::DisplayFromStr>>',
                                parentNode,
                                traitOptions,
                            );
                        } else if (
                            isNode(resolvedNestedType, 'arrayTypeNode') &&
                            isNode(resolvedNestedType.count, 'fixedCountNode') &&
                            resolvedNestedType.count.value > 32
                        ) {
                            derive = getSerdeFieldAttribute('serde_big_array::BigArray', parentNode, traitOptions);
                        } else if (
                            isNode(resolvedNestedType, ['bytesTypeNode', 'stringTypeNode']) &&
                            typeof fieldSize === 'number' &&
                            fieldSize > 32
                        ) {
                            derive = getSerdeFieldAttribute(
                                'serde_with::As::<serde_with::Bytes>',
                                parentNode,
                                traitOptions,
                            );
                        }
                    }

                    return {
                        ...fieldManifest,
                        type: inlineStruct
                            ? `${docblock}${derive}${fieldName}: ${fieldManifest.type},`
                            : `${docblock}${derive}pub ${fieldName}: ${fieldManifest.type},`,
                    };
                },

                visitStructType(structType, { self }) {
                    const originalParentName = parentName;

                    if (!originalParentName) {
                        // TODO: Add to the Rust validator.
                        throw new Error('Struct type must have a parent name.');
                    }

                    const fields = (structType.fields ?? []).map(field => visit(field, self));
                    const fieldTypes = fields.map(field => field.type).join('\n');
                    const mergedManifest = mergeManifests(fields);

                    if (nestedStruct) {
                        const nestedTraits = getTraitsFromNode(
                            definedTypeNode({ identifier: originalParentName, type: structType }),
                        );
                        mergedManifest.imports.mergeWith(nestedTraits.imports);
                        return {
                            ...mergedManifest,
                            nestedStructs: [
                                ...mergedManifest.nestedStructs,
                                `${nestedTraits.render}pub struct ${pascalCase(originalParentName)} {\n${fieldTypes}\n}`,
                            ],
                            type: pascalCase(originalParentName),
                        };
                    }

                    if (inlineStruct) {
                        return { ...mergedManifest, type: `{\n${fieldTypes}\n}` };
                    }

                    return {
                        ...mergedManifest,
                        type: `pub struct ${pascalCase(originalParentName)} {\n${fieldTypes}\n}`,
                    };
                },

                visitTupleType(tupleType, { self }) {
                    const items = (tupleType.items ?? []).map(item => visit(item, self));
                    const mergedManifest = mergeManifests(items);

                    return {
                        ...mergedManifest,
                        type: `(${items.map(item => item.type).join(', ')})`,
                    };
                },

                visitZeroableOptionType(node) {
                    throw new CodamaError(CODAMA_ERROR__RENDERERS__UNSUPPORTED_NODE, { path: [node] });
                },
            }),
    );
}

/**
 * The size of a type node from its own transforms, i.e. a fixed number of bytes or a size prefix.
 * Transforms apply innermost first, so the first size transform is the one closest to the data.
 */
function getSize(node: TypeNode): IntegerTypeNode | number | null {
    for (const transform of node.transforms ?? []) {
        if (isNode(transform, 'fixedSizeTransformNode')) return transform.size;
        if (isNode(transform, 'sizePrefixTransformNode')) return transform.prefix;
    }
    return null;
}

function mergeManifests(manifests: TypeManifest[]): Pick<TypeManifest, 'imports' | 'nestedStructs'> {
    return {
        imports: new ImportMap().mergeWith(...manifests.map(td => td.imports)),
        nestedStructs: manifests.flatMap(m => m.nestedStructs),
    };
}
