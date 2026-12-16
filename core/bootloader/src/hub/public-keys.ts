// Patchwork's public access, the way pushwork does it (pushwork's src/apps.ts,
// on its subduction-keyhive-eoy-2026 branch): an app has an Anyone group,
// publishes a key for it, and ships the key. A doc is public once Anyone is a
// member of it; whoever imported the key gets what the key gives on it.
//
//   app owner ─[admin]→ Anyone ─[read or edit]→ key ─[…]→ each holder
//   doc ─[read or edit]→ Anyone                   (made public)
//
// Each key was made by an identity that existed only to make it, so nobody
// can withdraw one: a key is replaced by rotating, never revoked. Keyhive
// doesn't keep a key's reader secret in its archive, so the worker imports
// both on every start.

/**
 * Pushwork's `patchwork` app (its `APPS.patchwork`), so a repo pushwork makes
 * public to Patchwork opens here, and the other way round. A read key
 * (`publish`): holders read as its reader and can't write.
 */
export const PUBLIC_READ_KEY =
  "S0hVAHAaug0b+qZGHrc5u3QK77QIdk9KAnD6uqgj6moQAjeQkYNJnerC+2fUcaJYZsn1RnjF2tOYdzRpZxfmhy3loKkBew4PtA9rfBcslNsnSi7IR3Ix9Sbu3Wzd9zScUiAGaX0Bmtb8NOrnkeuRPgBgRZ5pl+W+/VnrXRtmf8gPTa167yRtt51+3ml1oN9JXA/0uCZcE2JEuR1jjY8uun07i1H8RARLSEQAYOHfb9qDHgopOf2Xzb6MQ5rtnYpHRxGUWVQ1qprVhY5Cew4PtA9rfBcslNsnSi7IR3Ix9Sbu3Wzd9zScUiAGaX1wGroNG/qmRh63Obt0Cu+0CHZPSgJw+rqoI+pqEAI3kFIA1p+qwd7LuijXcOocQPiEAdf7uKb4UmtAOmjm2KPU+YuizmDvJy8RswgeWPxT0kDDhpWQwmhmoVN5lSfIjWAzAUtIRAB7Dg+0D2t8FyyU2ydKLshHcjH1Ju7dbN33NJxSIAZpfUJDbVv3vz/rs1sygeLkfI20gHbfKLI1lkOfOijwaW6E3XAaug0b+qZGHrc5u3QK77QIdk9KAnD6uqgj6moQAjeQTAD0JQ6LLRzz2jqxMia1iH+qcwEpEEjJXlqHz1dGNF0xG8VB0ULcd7J4ns2ZUmOv3kcDjBlYxceLJlWLIEwu/1YHS0hEAHAaug0b+qZGHrc5u3QK77QIdk9KAnD6uqgj6moQAjeQQmDh32/agx4KKTn9l82+jEOa7Z2KR0cRlFlUNaqa1YWOcBq6DRv6pkYetzm7dArvtAh2T0oCcPq6qCPqahACN5BBAGfr6s6zmdqeYic6ou0VelGL3tim3QOGG9eYHCkOizBLV1oJ59N9auAkw+tBX8lg5Vc4Z+t52vzkYnRIbSnBgAZLSFAAew4PtA9rfBcslNsnSi7IR3Ix9Sbu3Wzd9zScUiAGaX0gmtb8NOrnkeuRPgBgRZ5pl+W+/VnrXRtmf8gPTa167yQZ4nBRMoOfaCY3BkGXAXkmgkOsU+k0mYZ2WCpX9nAIzYCbDsG5VN6uQRXx9p8HD1RSsxE/mqWqiwqU17olfGMB";

/**
 * Patchwork's edit app, made as pushwork's `scripts/app-key.ts --edit` makes
 * one (`issuePublishedKey` at Edit): holders act as the key's identity, with
 * Edit on whatever its Anyone is given Edit on. Pushwork doesn't ship it.
 */
export const PUBLIC_EDIT_KEY =
  "S0hVAAQiZTn2lWzDsKjegRP152wxcQinuLvQxVi9D5c4ZlfLBdpHz1zkFt2OZKWSfUMg6iu+LH58B+xLwwmU8ud5DhABLGifvawbdPK/+14IHbxMLvho63aSog9tvEAE8yPLiE0HACeaFD15KInC4aCqUW8XkseY37du/PUzCsQ9NvenLm4H7q74KRAbUy0DqgOPLXDa2LO+9xdAWsPswtyjaWkUQTSsAXX/F97PCTQt2N4BHwFg9ygLvgzidy8QtAnLfsUi1kqqTxGQ0uPY51++miReY8f3B0Y05QfcC/e6FuPLcOCAncRnMKc/IRYDZboHfaAqBI6/E5XpMcs0yBpMFqXBbqDaVeJCuK88KFwsBs4S0qljaZDcaePdf3dG6/l38oFunQJ/40tNehcv4Z0MsCYYuBNL2Aa6pokg+z78NGj0hCFUWCR86mp/byPz72iZlEtW1LIVdb8/9MbBwByLiJTdg8QK7pzlhVDDWPixbp4JUVME/nZQVgNfMPdgpR15XnsH6vYR4eZv0vvsDZ2Qx3LuMVXSjRWX54hJMK4cMCguZX/GmcLavJfkwjcTRyUZu5U3RSfxGK3BfpbO7hyUjgaXJjsvMqC6/6GTGo47ZSs6vjPM5r0gMcOCCTjvh4EmvzW102lHnQYFsYlgtgKs59K7E8E3LbjxeZ4QimIrlQJURkqWtuOU1CgzO0etqUupOXiVibZfp9MAeH37QW5N6uPN/QNLSFAALGifvawbdPK/+14IHbxMLvho63aSog9tvEAE8yPLiE0g02lHnQYFsYlgtgKs59K7E8E3LbjxeZ4QimIrlQJURkpkXaADJek6AMwoTtKyxbK/vPjEmK3oquvCCHPKbBUnIzh3tIIAozxWdnrFZPDJcAdiHvu4/AO2QqyDCpch8zoMS0hEAAQiZTn2lWzDsKjegRP152wxcQinuLvQxVi9D5c4ZlfLQuO2qzhkZK94L/UEG3n2QXjSpFbyvFway9duk79ugAeGBCJlOfaVbMOwqN6BE/XnbDFxCKe4u9DFWL0PlzhmV8tBAM0gPYVKy2i7yIO1vXZDhWWr5QNzH93U+kSigckiZxKd5hw52hbv73usbntVKNF2VEt5ngYXiOUhcZizepVPNAtLSEQA47arOGRkr3gv9QQbefZBeNKkVvK8XBrL126Tv26AB4ZCLGifvawbdPK/+14IHbxMLvho63aSog9tvEAE8yPLiE0EImU59pVsw7Co3oET9edsMXEIp7i70MVYvQ+XOGZXy0UAqa6bJK60ci8d0vIOVHV1hjpgmxdvOHRwah6O/9Q13xf3k2EWBHci1GabRD0FUJuVK35HZm+kH45CNm7eAfOGCg==";
