# Migration guides

## From 3.x to 4.0

`@codama/renderers-rust` 4.0 renders IDLs of the [Codama spec v2](https://github.com/codama-idl/spec/blob/main/MIGRATION.md#from-1x-to-20). The good news is that, for most programs, the generated Rust code is exactly the same as before: the changes are about the IDLs the renderer accepts and the options you pass to it.

This guide compares 4.0 with 3.2.1, the latest 3.x release. If you're on an earlier 3.x release, update to 3.2.1 first, as it escapes the IDL values written into generated code, e.g. docs become `#[cfg_attr(not(doctest), doc = "…")]` attributes.

### Quick migration

Most projects get through the upgrade in four steps. The sections after this one go through every change in detail, should you need them.

**1. Install the new versions.** While 4.0 is in development, its releases publish under the `rc` dist-tag, and `latest` still points at 3.x. Ask for the release candidates explicitly, together with the Codama v2 CLI, and make sure you run Node.js 22.12.0 or later.

```sh
pnpm add -D @codama/renderers-rust@rc codama@rc @codama/upgrade@rc
```

**2. Upgrade your IDL.** The renderer only accepts IDLs of the v2 standard and rejects others with a `CODAMA_ERROR__VERSION_MISMATCH` error, so upgrade yours once and commit the result. Anchor IDLs don't need this step, as `@codama/nodes-from-anchor` converts them to v2 directly.

```sh
pnpm codama upgrade program/idl.json
```

If you'd rather keep your IDL as it is, upgrade it on the fly instead, by adding [`@codama/upgrade`](https://github.com/codama-idl/codama/tree/main/packages/upgrade) as a `before` visitor of your Codama configuration:

```json
{
    "idl": "program/idl.json",
    "before": ["@codama/upgrade"],
    "scripts": {
        "rust": { "from": "@codama/renderers-rust", "args": ["clients/rust"] }
    }
}
```

**3. Check your option keys.** If you use `linkOverrides` or `traitOptions.overrides`, keys must now match identifiers exactly, as they appear in the IDL. IDLs upgraded from 1.x keep their camelCase names, so this mostly affects IDLs created from Anchor, whose names now keep their original casing. See [Option keys match identifiers exactly](#option-keys-match-identifiers-exactly).

**4. Regenerate your client.** Run `pnpm codama run --all`. You should see little to no change in the generated code, apart from the edge cases listed under [Generated code](#generated-code).

### Option keys match identifiers exactly

Identifiers keep their original casing in v2, e.g. `Counter` or `transfer_tokens` from an Anchor IDL. Keys of `linkOverrides` and `traitOptions.overrides` are now compared with identifiers as they are, rather than by their camelCase form.

If your IDL was upgraded from 1.x, its identifiers are still the camelCase names you used before, so your keys keep working. You only need to update keys whose casing differs from the IDL, which typically happens with IDLs created from Anchor:

```ts
// Anchor IDL with a `Counter` type and a `transfer_tokens` instruction.
// 3.x: keys were camelCase names.
renderVisitor('clients/rust', {
    linkOverrides: { definedTypes: { counter: 'hooked' }, instructions: { transferTokens: 'hooked' } },
});

// 4.0: keys are identifiers as they appear in the IDL.
renderVisitor('clients/rust', {
    linkOverrides: { definedTypes: { Counter: 'hooked' }, instructions: { transfer_tokens: 'hooked' } },
});
```

The `resolvers` key of `linkOverrides` is also removed, since resolvers are no longer value nodes in Codama v2 and the renderer never rendered them anyway.

### Account and instruction data must be structs

Instruction arguments are now read from the `data` of the instruction. v2 IDLs can also describe account or instruction data with other types, e.g. a link to a defined type, which the renderer doesn't support yet and rejects with a `CODAMA_ERROR__RENDERERS__UNSUPPORTED_NODE` error. You won't run into this with IDLs upgraded from v1 or with Anchor IDLs, as they always use structs.

### Generated code

The generated clients of our e2e programs (system, token, memo, Anchor and others) are unchanged from 3.2.1. Only two edge cases differ:

- Struct values, e.g. in constants or default values, now use the snake_case form of their field names, matching the fields of the generated structs.
- Instruction arguments whose default value is injected from the instruction context, e.g. the account bumps `codama upgrade` produces, are required arguments of the builder, just as they were before upgrading the IDL.
