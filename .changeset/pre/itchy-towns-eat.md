---
'@codama/renderers-rust': patch
---

Ignore injected default values of instruction arguments, such as those `codama upgrade` produces from account bump defaults, instead of failing to render them. These arguments are required, as they were before.
