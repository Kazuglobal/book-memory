# Quota retry undercount probe

This probe is local-only. It models requestTextFromGemini and
requestJsonFromGemini with three malformed JSON rounds, each preceded by a
timeout and one timeout retry. It compares the old outer charge with fixed
per-provider charge.

Run:

~~~sh
node quota-retry-undercount.mjs
~~~

No API key, network access, or application database is required.
