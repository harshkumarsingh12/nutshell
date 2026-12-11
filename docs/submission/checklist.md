# Submission checklist (Gate 3, #29)

Code Relay 5.0 · IIT Bhubaneswar x TrueFoundry · Web2 track "Agentic AI & Automation" · Prototype tier.
Deadline 12 Dec 2026 23:59 IST. Upload by 20:59 IST.

## Artifacts

- [ ] Pitch deck PDF, ≤ 10 slides, ≤ 10 MB, official template (#26)
- [ ] Agent Card PDF, 1 page, `AgentCard_<TeamName>.pdf`, word-for-word in sync with the deck (#27)
- [ ] Demo video ≤ 3:00, link opens without login (#28)
- [ ] Public GitHub repo URL, tag `v0.1.0-prototype` (#24)

## Rubric must-haves

- [ ] Tool Approval shown live (guard.post_verified_report)
- [ ] ≥ 4 TrueForge capabilities shown (we claim 5; Memory cut)
- [ ] Real public open-source bugs only; SYNTHETIC fixtures labelled
- [ ] Free/open models only (NFR-05); model named in README and deck

## Honesty

- [ ] Every number labelled `[DESIGN]` / `[TARGET]` / `[MEASURED]` (NFR-04)
- [ ] Ties with the baseline shown as ties
- [ ] Pre-existing code disclosed (README)
- [ ] Isolation claim matches Gate 1 evidence

## Safety

- [ ] `gitleaks` clean on full history (NFR-02)
- [ ] Only our forks touched; no upstream issues, comments or PRs
- [ ] `git log --format=%B | grep -iE 'co-authored-by|generated with'` returns nothing (NFR-06)
