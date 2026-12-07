---
"@inkandswitch/patchwork-filesystem": patch
"@inkandswitch/patchwork-elements": patch
"@inkandswitch/patchwork-plugins": patch
---

Normalize plugin IDs to lowercase during discovery, registration, and saved-package hydration, and accept existing mixed-case IDs in lookups and tool selection.

When a package has IDs that differ only by case within the same plugin type, the first is used and the others are ignored. Rename the conflicting IDs to keep them distinct.
