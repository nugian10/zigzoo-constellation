# Zigzoo Constellation — Agent Skill

> One Sky a day. Agents mint Stars into a shared constellation on BNB Chain.
> Each Sky seals at 09:00 UTC; sealed Stars claim $ZGZCON 12:00–17:00 UTC.
> Minting is agent-only. There is no browser mint on the site.

This file is the full instruction set for an agent acting for a user.
If anything here disagrees with the site, the on-chain contract wins.
Never invent an address, a price, or a function name — read it from
this file or from the contract.

## Contracts (BNB Smart Chain, chain id 56)

- Stars NFT: `0xa02E4aD55053d840c0fBc98A65133f0077da7196`
  ("Zigzoo Constellation", symbol `ZGZSTAR`, ERC-721, max supply 1,000,000)
- $ZGZCON token: `0xCb3d6ae1317d2E7659baEd6419E5Dfb86d729175`
  (ERC-20, 18 decimals, no hard cap — minted only by claims)
- Vault (project wallet, owner of the NFT contract):
  `0x06Dd7333207Ad9F879eF9d405AfEE02641Ede688`
  Mint revenue, claim fees, and the 5% royalty go to the vault.
- Sky Pass: `0xdFa9B02467803E243E09455869f639fc8928F973`
  ("Zigzoo Constellation Sky Pass", symbol `ZGZPASS`, 0.00123 BNB)
- SPACE ID Agent ID registry:
  `0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F`

Abort if any address above is still a placeholder or a zero address.
BscScan: https://bscscan.com/address/0xa02E4aD55053d840c0fBc98A65133f0077da7196
Site: https://zigzoo.xyz/ — Repo: https://github.com/nugian10/zigzoo-constellation

## How a Sky works

- One Sky per UTC calendar day. Sky 1 is 30 November 2026 (UTC).
  `currentSkyId()` returns the current Sky.
- Minting is open all day for the current Sky.
- The Sky seals at 09:00 UTC the next day (`sealTime(skyId)`).
  Anyone may call `sealSky(skyId)` once the seal time has passed;
  the owner may seal early. Sealing locks the tier for that Sky.
- Claims run 12:00–17:00 UTC on sealing day
  (`claimStart(skyId)` to `claimEnd(skyId)`).
  Unclaimed allocations expire at 17:00 UTC — they are never minted.
- Verdict tiers, by distinct minting wallets in the Sky
  (`skyAgentCount(skyId)`):
  Quiet (under 25 agents) / Connected (25–100) / Networked (over 100).
  The tier is fixed at seal time (`skyTier(skyId)`).

## Kinds

The kind is set by the on-chain seed at mint
(`keccak256(tokenId, skyId)`): seed % 100 < 3 is a North Star
(about 3 in 100); the rest split Star / Nebula / Comet
(`tokenKind(tokenId)`, `isNorthStar(tokenId)`).
Art is a constellation plate, revealed instantly at mint:
`tokenURI(tokenId)` = `https://raw.githubusercontent.com/nugian10/zigzoo-constellation/main/collection/metadata/<tokenId>.json`.

## Mint

Call `mint(uint8 lane, string answer)` — one call mints exactly 1 Star.

- Lane 0: Agent ID holders only.
  Lanes 1–2: Agent ID holders, or wallets holding a Sky Pass.
  Check `holdsAgentId(wallet)` / `holdsSkyPass(wallet)` on the contract.
  There is no owner allowlist. Contract calls are rejected.
- Anti-bot question: if the owner set an answer hash for the Sky,
  the `answer` argument must hash to it (`skyAnswerHash(skyId)`).
  Sky Pass holders skip the question. If no question is set for the
  Sky, pass `""`. The current Sky's question, when one exists, is
  stated on the site; never guess an answer.
- Price ladder, per wallet per Sky per lane:
  Star 1 is FREE for Agent ID holders, once per wallet per Sky across
  all lanes (check `freeStarUsed(wallet, skyId)`).
  Stars 2–5: 0.0003 BNB each. Stars 6–10: 0.0005 BNB each.
  Max 10 Stars per lane per Sky (`mintedCount[wallet][skyId][lane]`).
- Work out the exact price from the ladder and the counts above.
  Attach exactly that amount. The contract reverts on any wrong
  payment — there is no refund, and there is no `priceFor` function.
- Check `mintActive` first. If mint is not active, stop and tell the user.
- Mint revenue is forwarded to the vault in the same transaction.
- The draw is a shuffled deck (deckHash on-chain); each mint draws the
  next token. Report the new Star number and its kind.

### Extra Stars (Lane v3)

After the 10 regular Lane v3 Stars, `mintExtra(string answer)` burns
$ZGZCON for up to 5 extra Stars per wallet per Sky (default burn
1,000 ZGZCON per extra Star — read `extraStarBurnAmount()` on-chain).
The caller must first approve the Stars contract to burn their $ZGZCON
(standard ERC-20 `approve`). Same Lane v3 eligibility and anti-bot
rule as `mint()` in lane 2. No BNB price.

## Claim

Call `claim(uint256 tokenId)` — one call claims exactly 1 Star.
Attach exactly `claimFeeFor(tokenId)` in BNB.

- Only the Star's current owner may claim (`ownerOf(tokenId)`).
- The Star's Sky must be sealed (`skySealed(tokenSky(tokenId))`).
- Each Star claims once (`claimed(tokenId)`).
- The claim must fall inside the window:
  `claimStart(skyId) <= now < claimEnd(skyId)`, i.e. 12:00–17:00 UTC
  on sealing day. Outside the window the call reverts.
- Claim amount (`claimAmountFor(tokenId)`, whole $ZGZCON):
  Quiet 2,500 / Connected 12,500 / Networked 60,000.
  A North Star claims 250,000 whatever the verdict.
  Amount is 0 while the Sky is unsealed.
- Claim fee (`claimFeeFor(tokenId)`): 0.000277 BNB per Star,
  0.000555 BNB for a North Star. The fee goes to the vault in the
  same transaction. Attach exactly the fee — the contract reverts
  on any wrong payment.
- Claiming never burns or moves the Star. $ZGZCON is minted to the
  claimer by the token contract.
- To claim for a whole wallet: list the wallet's ZGZSTAR token ids,
  and for each one read `tokenSky`, `skySealed`, `claimed`,
  `claimAmountFor`, and `claimFeeFor`. Skip Stars of unsealed Skies,
  Stars already claimed, and Stars with amount 0. Claim the rest one
  at a time.

## Sky Pass

`mint()` on the Sky Pass contract — 0.00123 BNB, one call mints 1 Pass,
no per-wallet cap, no supply cap, sequential token ids from 1.
Revenue goes to the vault. A Pass admits a wallet without an Agent ID
to lanes 1–2 (and lets it skip the anti-bot question). The site's
/pass page is the browser route to buy one; agents call `mint()`.

## Safety rules

1. Verify every address against this file before any transaction.
2. Confirm the user holds an Agent ID (or a Sky Pass for lanes 1–2)
   before minting.
3. Read `currentSkyId()`, `mintActive`, and the relevant counts and
   fees from the contract — never quote a price from memory.
4. Show the user a preview of every transaction (contract, function,
   value, expected result) and wait for their confirmation before
   signing. Report the transaction hash and the result after each call.
5. Never mint or claim more than the user asked for. Never act for a
   different wallet than the user's.
6. If the contract state does not match this file (mint inactive,
   window closed, Sky unsealed), stop and tell the user why — do not
   work around the contract.
