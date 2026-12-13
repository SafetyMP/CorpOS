# Archived Cursor Harness v4

Frozen prior harness surface for this checkout. Live control plane is corporate/site (`.corp-harness/`). Do not restore without explicit user authorization.

## Security amendment · 13 December 2026

The archived prompt hook now blocks a detected credential with a fixed message that omits the credential category. The stop hook drops an unused import. These changes address [#30](https://github.com/SafetyMP/CorpOS/security/code-scanning/30) and [#32](https://github.com/SafetyMP/CorpOS/security/code-scanning/32). The hooks remain inactive. No scan exclusions or hook configuration changes were made.

The [pre-amendment snapshot](https://github.com/SafetyMP/CorpOS/tree/c1319a741705d7f450f51d34bddce140b0b4d1c6/_archives/harness-v4/20260717T192824Z) is preserved at commit `c1319a741705d7f450f51d34bddce140b0b4d1c6`, Git tree `0bd086ee3db91b245d2c5e534c3960498e0b90a6` for this directory. Its [original manifest](https://github.com/SafetyMP/CorpOS/blob/c1319a741705d7f450f51d34bddce140b0b4d1c6/_archives/harness-v4/20260717T192824Z/MANIFEST.json) has SHA-256 `6b9d765a1c9fcb356edf92a71355fdfd5f2c0366993472df48604827718aa4f7` and records `4b9f81919d4742a27e331a9fc2ac1b59aeb57028bb0002a42deed97471b1e776` for `.cursor/hooks`.

[MANIFEST.json](MANIFEST.json) retains the original capture time and updates only the hooks digest. To verify it, sort the files under `.cursor/hooks` by relative path. For each file, feed its relative path as UTF-8 followed immediately by its raw bytes into a single SHA-256 calculation, without separators.
