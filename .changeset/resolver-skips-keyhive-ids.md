---
"@inkandswitch/patchwork-bootloader": patch
---

The automerge worker no longer answers handoffs for automerge-repo v3 document ids of keyhive length (32 bytes or more). It stays quiet on the handoff channel for those so another handler can take them.
