# TimbangTawaran — design notes

- Equivalence: validators must agree on outcome AND winner AND the exact quality/price_score/final/qualified of every bid, recomputed deterministically from their own grades. Same bucket with different scores is rejected.
- Deterministic layer: quality/price/final + quality floor 40 + win margin 5, all recomputable from stored grades.
- Adversarial: buyer cannot bid, one bid per account+name, weights locked pre-bid and must sum 100, proposal pages delimited as untrusted data.
- Direct tests (deterministic layer): winner, no-clear-winner margin, no-qualified floor, bad weight sum rejected — all pass locally before deploy.
- Limitation: proposal quality is judged from the public page only; private attachments are out of scope by design.
