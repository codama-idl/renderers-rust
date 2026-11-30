---
'@codama/renderers-rust': patch
---

Include `num-traits` in the synced `Cargo.toml` whenever `num-derive` is used, since the code derived by `num-derive` depends on it.
