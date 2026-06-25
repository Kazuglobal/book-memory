# Goal: Release Security, Global Readiness, and Realistic Book Experience

## Original Request

現在のプロダクトを、セキュリティ事故が起こりにくく、日本だけでなく海外の方も利用できる状態にしてリリースできるようにする。さらに絵本の表紙をよりリアルな表紙に近づけ、ページめくりもリアルにする。未達内容を順に確認してGoalを達成する。

## Current Tranche

Recover and finish the release-readiness tranche after local implementation work has already added security gates, global/legal surfaces, storage configuration, codex-security reports, and a QA BookViewer route. The next run must verify the current dirty diff, rerun build/browser checks now that disk space has recovered, and close or explicitly block remaining release items with receipts.

## Input Shape

recovery

## Non-Negotiable Constraints

- Do not revert user or pre-existing workspace changes.
- Keep implementation edits scoped to release/security/global/book-experience work.
- Use browser verification for local UI targets when possible.
- Treat legal review, Stripe production setup, managed database backups, and provider storage policies as external release blockers unless concrete credentials/access are available.
- Maintain durable receipts in `docs/goals/release-security-global-book-experience/state.yaml`.

## Likely Misfire

Calling the Goal complete because many local code changes exist, while build/browser verification, production service setup, or final audit evidence is still missing.

## Completion Proof

The Goal is complete only when:

- TypeScript passes.
- Focused route/security/config/book-experience tests pass.
- Next production build passes or is blocked with a concrete non-code environmental reason.
- Browser QA covers `/`, `/en`, `/en/legal`, `/en/legal/privacy`, `/shelf/new`, and `/qa/book-viewer`.
- A final audit maps implemented controls and remaining external blockers to the original user outcome.

## Starter Command

```text
/goal Follow docs/goals/release-security-global-book-experience/goal.md.
```
