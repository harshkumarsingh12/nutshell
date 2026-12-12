# Submission checklist (Gate 3, #32)

Code Relay 5.0 · IIT Bhubaneswar x TrueFoundry · Web2 track "Agentic AI & Automation" · Prototype tier.
Deadline 12 Dec 2026 23:59 IST. Upload by 20:59 IST.

The Round 1 form takes the presentation (mandatory), the Agent Card (optional) and two Yes/No answers. The
prototype is a link inside the presentation; there is no video field.

## Artifacts

- [ ] Pitch deck PDF, ≤ 10 slides, ≤ 10 MB, official template (#29)
- [x] Agent Card PDF, 1 page, `AgentCard_<TeamName>.pdf`, same wording and numbers as the deck (#30)
- [x] Demo video ≤ 3:00 (2:57), attached to the `v0.1.0-prototype` release (#31)
- [x] Public GitHub repo URL, tag `v0.1.0-prototype` (#27)

## Rubric must-haves

- [ ] Tool Approval shown live: **not met**. guard's checks are [MEASURED] in tests; the TrueForge approval card is
      [DESIGN] because TrueForge blocks registering a localhost MCP URL (Gate 1).
- [ ] ≥ 4 TrueForge capabilities shown: **claimed as [DESIGN]**, not shown running.
- [x] Real public open-source bugs only; SYNTHETIC fixtures labelled
- [x] Free/open models only (NFR-05); model named in README and deck

## Honesty

- [x] Every number labelled `[DESIGN]` / `[TARGET]` / `[MEASURED]` (NFR-04)
- [x] Ties and losses with the baseline shown as is
- [x] Pre-existing code disclosed (README)
- [x] Isolation claim matches Gate 1 evidence (non-isolated local runner)

## Safety

- [x] `gitleaks` clean on full history (NFR-02)
- [x] Only our forks touched; no upstream issues, comments or PRs
- [x] No AI co-author trailers in history (NFR-06). `git log` does show 3 `Co-authored-by: dependabot[bot]` lines
      from squash-merged Dependabot PRs #1-#3; they are bot, not AI, attribution.
