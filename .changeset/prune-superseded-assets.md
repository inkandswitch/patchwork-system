---
"@inkandswitch/patchwork-bootloader": patch
---

The service worker drops cached package files of superseded versions. Resolved assets are cached under their exact heads and never replaced, so every build of a package that was ever loaded stayed in the cache: gigabytes, for a big package published often. After storing one, the worker now keeps only the two most recently stored versions of each doc (the newest, and the one an open tab may still be on), and sweeps a cache kept by an older worker when it activates. A dropped file that's asked for again is resolved again from local storage.
