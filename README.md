# TimbangTawaran — GenLayer Intelligent Contract

Weighted tender evaluator with a no-clear-winner guard. The buyer locks
2-5 criteria whose weights sum to exactly 100 before any bid exists;
vendors submit their own priced bids with public proposal URLs (one per
account/name, buyer cannot bid, no late bids after close). Validators
independently fetch every proposal and grade each criterion 0/1/2,
agreeing on outcome, winner and the exact quality/final score of
every bid — consensus binds the scores, not just the bucket. Scoring
is deterministic in-contract: quality from weighted grades, price score
from the lowest bid, final = 70% quality + 30% price. Quality below 40
can never win at any price; a top-two margin under 5 points yields
NO_CLEAR_WINNER instead of a coin-flip award. A losing vendor gets one
challenge re-evaluation. Holds no funds; the award decision is a public
record an external payment flow can reference.

Contract (Studionet, chain 61999):
0x68f7d9769c1A81E2B8F81dFaF65E1225C06e7F2b
Deploy tx:
0xa054bc2a7d9b5256eaa5a0a753fd34aa190231586e2479cfb8f9e6eb899bdbcc

Demo TT-1 (documentation-portal tender, 3 bids): WINNER_SELECTED
AlphaDocs, quality 90, final 81. The cheapest bid (BetaDocs, price 500,
example.com) scored quality 10 and was blocked by the quality floor
despite a perfect price score (final 37, not qualified).
Evaluate tx 0x2a7eb22b6aae612a53f680d41f5a8121ed9f8acf737c25236453c400c42e31cd
Finalize tx 0xd6d52149725912ff306f0c210cce4c753f765a259350d7857932c3768d323e8c

Demo TT-2 (identical proposals, prices 500 vs 510): NO_CLEAR_WINNER,
finals 93 vs 92 — the margin guard refused to crown a coin-flip winner.
Evaluate tx 0xbc03ea9e7ace1f2621dc360acd490f001b2a56c57386920a16e82d72a5405145
Finalize tx 0x646e75df0c845f2540516612d82f9aedc3fa089e961b768a6fafa367faf87cae

Deterministic rejection proof: a second bid from the same vendor account
reverted on-chain in the demo run.

API: create_tender(title, criteria["weight|text", ...]) ->
add_bid(tender_id, vendor, price, proposal_url) -> close_tender ->
evaluate -> challenge(reason) | waive_challenge -> finalize;
views get_tender, list_tenders.
