---
"@inkandswitch/patchwork-filesystem": patch
"@inkandswitch/patchwork-elements": patch
---

`packages.pluginsOf(entry, type?)` gives the plugin views of one package entry, made the same way as `packages.plugins(type)`. An entry that is no longer current, like one from a `removed` or `replaced` event, gets views with no `module`, so it isn't credited with its successor's loaded code.

`onToolsChange` uses it: `registered` reports only the added or replaced package's tools, and `removed` now reports the tools a removed package took away, where before it reported none.
