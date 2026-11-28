# Product scope: 105 historical names != 105 unique implementations

[release_scope.json](../shared/plugins/release_scope.json) is a **candidate review register**, not an approval. It contains all 105 historical claims with stable identifiers, category, compatibility targets (desktop Windows/macOS/Linux and physical Android/iOS), a decision class, risks, lawful alternatives where needed, and required independent QA evidence.

Three historical pairs refer to essentially the **same underlying delivery unit**:
- `legacy-071 Auto-responder` maps to `legacy-007 Auto-reply`;
- `legacy-072 Message scheduler` maps to `legacy-006 Message scheduling`;
- `legacy-080 Terminal` maps to `legacy-049 Terminal emulator`.

Therefore there are **105 named claims and 102 distinct delivery units**, not 105 independent plugin implementations. Both numbers are reported without inflating the verified count. If feature definitions split or merge, the ledger and test baseline must be reviewed first.

**Blockers:** payment/Premium/Stars bypass claims are prohibited; lawful alternatives are read-only server entitlement displays and official purchase links. Spotify downloading of protected media is not supported; Spotify OAuth, metadata or authorized playback must respect its API terms. Two old utility entries are unspecified and require real requirements. Automation, developer tools, file export, personal-data categories, wallet, health and VPN extensions need platform-specific entitlements, consent, security review and regulated-service checks.

A product owner and independent security reviewer must approve each distinct canonical delivery unit **after** requirements, lawful scope, permissions, compatibility, tests and resource costs are defined. An approval cannot be inferred from its presence in this manifest or from a GitHub merge. The `approval_status` field is intentionally pending/blocked for all 105 entries.

## Release acceptance
1. Replace vague legacy labels with executable acceptance cases, per-platform behaviors and architecture design.
2. Implement each canonical delivery once. Aliases may present separate UI labels but cannot contribute extra verified implementation credit.
3. Enforce signed data package preflight and capabilities; do not enable executable code until OS-process/WASI sandbox, revocation, migration and independent penetration testing are real.
4. Validate build, E2E and edge-case behavior on physical devices; retain reviewer-signed immutable evidence.
5. Do not report 105/105 until every claim is legitimately satisfied **and** all 102 canonical delivery units have been validated. Incompatible claims require explicitly approved legitimate replacements, not simulated success.
