---
'@codama/renderers-rust': patch
---

Escape and validate IDL values written into generated code. Docs and error messages are split into one doc comment per line, error messages are rendered as escaped format string literals, e.g. `Expected {amount}` becomes `#[error("Expected {{amount}}")]`, and addresses and string values are rendered as escaped Rust string literals. Names of struct values are now rendered in snake case, like the fields they set. Attributes rendered as they are, such as sizes, counts, error codes, enum discriminators, number formats and and number and boolean values, must hold a value of their type, or rendering throws `CODAMA_ERROR__RENDERERS__UNSUPPORTED_NODE`. Account flags, i.e. `isSigner`, `isWritable` and `isOptional`, must be booleans too, or `either` for `isSigner`. Attributes given with another type, e.g. a size given as a string, now throw instead of being rendered as they are, and error codes must be non-negative integers.

Thanks to HEY Research Lab for reporting this.
