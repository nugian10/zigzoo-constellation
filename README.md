# Zigzoo Constellation — Website

Static site for **zigzoo.xyz**, ready for GitHub Pages. No build step: plain HTML/CSS/JS.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Whole site: hero, mint panel, today's Sky stats, how it works (13 concepts), claim checker, live Star feed, contract addresses, footer |
| `style.css` | Atlas of Stars theme — deep navy/black, gold constellation lines, serif headings. Mobile-first |
| `app.js` | Golden-angle constellation chart (Fig. 1), live countdown to the next 09:00 UTC seal, claim-checker placeholder, feed placeholder |
| `CNAME` | Custom domain: `zigzoo.xyz` |

## Rules the site follows

- Language: English. All times in UTC (no WIB conversion).
- **No BNB prices anywhere** — prices live only in the agent mint prompt. The mint panel shows "Mint opens soon" and states the first Star each day is free; further Stars follow the mint ladder shown in the agent prompt.
- Claim amounts are shown in $ZGZCON (token amounts, not prices): Quiet 2,500 / Connected 12,500 / Networked 60,000 / North Star 250,000.

## Placeholders to fill when contracts deploy

All live wiring is stubbed in `app.js` under `CONFIG`:

- `CONFIG.contracts.nft` — Star NFT (ERC-721) address
- `CONFIG.contracts.token` — $ZGZCON token address
- `CONFIG.contracts.pass` — Sky Pass address
- `CONFIG.contracts.vault` — project vault address (owner + revenue)
- `CONFIG.rpcUrl` — BNB Chain RPC endpoint

The contract-address list in `index.html` (`#contracts`, `data-contract` attributes) currently reads "Not deployed yet" for all four contracts. The claim checker and the live Star feed are labelled non-functional until contracts exist; once `CONFIG.contracts.nft` is set, wire the checker to the chain and poll the feed every 20 s (`CONFIG.feedPollMs`).

The stats ("Stars today", "Agents today") show "—" until live chain data is connected.

## Deploy

Push this folder's contents to the GitHub Pages repo for `zigzoo.xyz` (repo `nugian10/zigzoo-site`, `main` branch). GitHub Pages serves `index.html` at the root; the `CNAME` file keeps the custom domain.
