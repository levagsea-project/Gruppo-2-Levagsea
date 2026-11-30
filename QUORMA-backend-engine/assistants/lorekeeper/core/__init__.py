"""What every domain of the service shares.

The service answers for one domain today (the lore: the archivist over QUORMA-vault) and will answer for a second
(the rules: l'Arbitro). A domain owns its sources, index, tools, wording and the guard lists of what it refuses; the
core owns what does not depend on the domain:

- `text`:  Italian normalisation, tokenising and stemming
- `embed`: the embedding client, the vector cache and vector top-k
- `guard`: the input guard's shared part (empty, length, injection, extraction, spoofed turns) and the rate limiter
- `http`:  the rate-limit key behind a proxy, the JSON API plumbing, the page with its CSP and security headers, CORS

Nothing in here may name a domain's content. Something moves here only when a second domain needs it.
"""
