# TimbangTawaran — GenLayer Intelligent Contract

Weighted tender evaluator with a no-clear-winner guard. The buyer locks
2-5 criteria whose weights sum to exactly 100 before any bid exists;
vendors submit their own priced bids with public proposal URLs (one per
account/name, buyer cannot bid, no late bids after close). Validators
independently fetch every proposal and grade each criterion 0/1/2,
agreeing on outcome, winner and a near-identical grade matrix. Scoring
is deterministic in-contract: quality from weighted grades, price score
from the lowest bid, final = 70% quality + 30% price. Quality below 40
can never win at any price; a top-two margin under 5 points yields
NO_CLEAR_WINNER instead of a coin-flip award. A losing vendor gets one
challenge re-evaluation. Holds no funds; the award decision is a public
record an external payment flow can reference.

Contract (Studionet, chain 61999):
0xFe0fff62d939cae3A6FABD86e25AB5da4f4B82d0
Deploy tx:
0x66be36336505cd4eb809613a6a21e8a4f5df28e5699d37990b8ba65714130d6d

Demo TT-1 (documentation-portal tender, 3 bids): WINNER_SELECTED
AlphaDocs, quality 100, final 88. The cheapest bid (BetaDocs, price 500,
example.com) scored quality 0 and was blocked by the quality floor
despite a perfect price score (final 30, not qualified).
Evaluate tx 0x9e7a3ae447c4ceb297cb43860b8b96b27eeefa42b59a24297d0f870ee80e42c3
Finalize tx 0xb685792d78fce34e1511e330fb37f7ef4eae502a26bf2437feefac567aee994c

Demo TT-2 (identical proposals, prices 500 vs 510): NO_CLEAR_WINNER,
finals 93 vs 92 — the margin guard refused to crown a coin-flip winner.
Evaluate tx 0x46d2a0646df247bc56e55c0b8b6b1e67512fd197271dc690bd7a87309436eb63
Finalize tx 0x671971eb775cce30b5c281828af2e19744759f9f7d32c40125eed4047ae15272

Deterministic rejection proof: a second bid from the same vendor account
reverted on-chain (tx
0xede0265ac96ba4bf78d4d337079a82b3b10434e21e91ac9ddd3a907f5e81635d).

API: create_tender(title, criteria["weight|text", ...]) ->
add_bid(tender_id, vendor, price, proposal_url) -> close_tender ->
evaluate -> challenge(reason) | waive_challenge -> finalize;
views get_tender, list_tenders.
