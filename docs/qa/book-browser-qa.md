# Book Browser QA

Last checked: 2026-05-14

Local QA data was prepared with:

```powershell
npm run qa:book-data
```

## Authenticated Book View

- URL: `http://localhost:3000/book/qa_production_like_book`
- Owner cookie: `ehon_owner_qa_production_like_book`
- Result: page loaded as an editable owner view with realistic book rendering, share controls, and regenerate controls.
- Screenshot: `docs/qa/authenticated-book-qa.png`

## Public Share View

- URL: `http://localhost:3000/share/11111111-2222-4333-8444-555555555555`
- API check: `GET /api/share/11111111-2222-4333-8444-555555555555` returned `200`.
- Result: page loaded as a public shared book view without owner-only controls.
- Screenshot: `docs/qa/public-share-book-qa.png`

## Notes

- QA data uses local SQLite and existing generated local images under `public/books`.
- The share link expires on `2026-12-31T23:59:59.000Z`.
- This is local browser QA evidence. Production launch still requires the deployed app to be checked against production storage and production data.
