/* Zigzoo Constellation — site logic
   Vault + Star NFT + $ZGZCON token + Sky Pass deployed and BscScan-verified 1 Dec 2026.
   Sky Pass wiring to the Star NFT contract is the last step. */

"use strict";

/* ---- Mobile nav toggle (hamburger) ---- */
(function mobileNav() {
  const btn = document.querySelector(".nav-toggle");
  const nav = document.getElementById("siteNav");
  if (!btn || !nav) return;
  btn.addEventListener("click", function () {
    const open = nav.classList.toggle("open");
    btn.setAttribute("aria-expanded", open ? "true" : "false");
  });
  nav.addEventListener("click", function (e) {
    if (e.target.tagName === "A") {
      nav.classList.remove("open");
      btn.setAttribute("aria-expanded", "false");
    }
  });
})();

/* ---- CONFIG: vault + Star NFT + token + Sky Pass live ---- */
const CONFIG = {
  chainId: 56, // BNB Chain
  rpcUrl: "https://bsc-dataseed.bnbchain.org",
  contracts: {
    nft: "0xa02E4aD55053d840c0fBc98A65133f0077da7196",   // Star NFT (ERC-721)
    token: "0xCb3d6ae1317d2E7659baEd6419E5Dfb86d729175", // $ZGZCON
    pass: "0xdFa9B02467803E243E09455869f639fc8928F973",  // Sky Pass (ZGZPASS, 0.00123 BNB)
    vault: "0x06Dd7333207Ad9F879eF9d405AfEE02641Ede688"  // Project vault (owner + revenue)
  },
  sealHourUtc: 9,       // Sky seals daily at 09:00 UTC
  claimStartHourUtc: 12,
  claimEndHourUtc: 17,  // unclaimed burns at 17:00 UTC
  feedPollMs: 20000     // live feed polls the chain every 20s (once live)
};

/* ---- Chain reads: plain fetch JSON-RPC eth_call, no libraries.
   uint256 arguments are encoded with padStart(64, "0") — the old
   slice(-64) pattern produced malformed calldata. ---- */
const Chain = (function () {
  var id = 0;

  function argUint(n) { return n.toString(16).padStart(64, "0"); }
  function argAddr(a) { return a.toLowerCase().replace(/^0x/, "").padStart(64, "0"); }

  // eth_call; returns the raw 0x hex result, or null on revert / RPC error.
  function call(to, data) {
    return fetch(CONFIG.rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "eth_call",
        params: [{ to: to, data: data }, "latest"] })
    }).then(function (r) { return r.json(); })
      .then(function (j) { return (j && j.result) ? j.result : null; })
      .catch(function () { return null; });
  }

  function uint(result) {
    if (!result) return null;
    try { return parseInt(result, 16); } catch (e) { return null; }
  }

  // Big values (wei, token amounts) as BigInt; null on failure.
  function big(result) {
    if (!result) return null;
    try { return BigInt(result); } catch (e) { return null; }
  }

  // Address in the last 20 bytes of a 32-byte word.
  function address(result) {
    if (!result || result.length < 42) return null;
    return "0x" + result.slice(-40);
  }

  return { argUint: argUint, argAddr: argAddr, call: call, uint: uint, big: big, address: address };
})();

/* ---- 4-byte function selectors (verified against the contracts) ---- */
const SEL = {
  currentSkyId: "0x52faf200",
  skyMintCount: "0x69b79f9e",
  skyAgentCount: "0xdbfd51bc",
  totalMinted: "0xa2309ff8",
  claimAmountFor: "0xbc13ea68",
  claimFeeFor: "0x2d057d5a",
  claimed: "0xdbe7e3bd",
  tokenSky: "0x63d969ae",
  tokenKind: "0x6496f269",
  ownerOf: "0x6352211e",
  skySealed: "0x40f918b2",
  skyTier: "0x9f832603",
  sealTime: "0xb869e617",
  claimStart: "0x04968b47",
  claimEnd: "0xe5fcbebb",
  totalSupply: "0x18160ddd",   // ERC-20 totalSupply()
  balanceOf: "0x70a08231"
};

const KIND_NAMES = ["Star", "Nebula", "Comet", "North Star"];
const TIER_NAMES = ["Quiet", "Connected", "Networked"];

/* ---- draws.json: draw index -> token ID (first 5,000 draws) ---- */
var drawsPromise = null;
function loadDraws() {
  if (!drawsPromise) {
    drawsPromise = fetch("draws.json").then(function (r) { return r.json(); })
      .catch(function () { return []; });
  }
  return drawsPromise;
}

function nftUint(selector, arg) {
  return Chain.call(CONFIG.contracts.nft, selector + Chain.argUint(arg)).then(Chain.uint);
}

function shortAddr(a) {
  return a.slice(0, 6) + "…" + a.slice(-4);
}

function fmtBnb(weiBig) {
  if (weiBig === null) return "—";
  var whole = weiBig / 1000000000000000000n;
  var frac = weiBig % 1000000000000000000n;
  var fracStr = frac.toString().padStart(18, "0").replace(/0+$/, "");
  return whole.toString() + (fracStr ? "." + fracStr : "") + " BNB";
}

function fmtNum(n) {
  return n.toLocaleString("en-US");
}

function fmtClock(ms) {
  if (ms < 0) ms = 0;
  var s = Math.floor(ms / 1000);
  var h = Math.floor(s / 3600);
  var m = Math.floor((s % 3600) / 60);
  var sec = s % 60;
  function pad(n) { return String(n).padStart(2, "0"); }
  return pad(h) + ":" + pad(m) + ":" + pad(sec);
}

/* ---- Animated constellation chart (Fig. 1) — a living sky ---- */
(function animateSky() {
  var canvas = document.getElementById("skyCanvas");
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext("2d");
  var CX = 200, CY = 200, R = 186;
  var GOLD = "#d8b36a";
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // 2x backing store for crisp lines on retina; draw in a 400x400 space.
  var SCALE = 2;
  canvas.width = 400 * SCALE;
  canvas.height = 400 * SCALE;
  ctx.scale(SCALE, SCALE);

  // Stars placed by the golden angle (137.508°), phyllotaxis pattern.
  var golden = 137.508 * (Math.PI / 180);
  var stars = [];
  var N = 26;
  for (var i = 0; i < N; i++) {
    var r = Math.sqrt((i + 0.5) / N) * R * 0.92;
    var a = i * golden;
    stars.push({
      hx: CX + Math.cos(a) * r, hy: CY + Math.sin(a) * r,
      x: 0, y: 0,
      big: i < 14,
      drift: 3 + Math.random() * 5,          // px of gentle wander around home
      speed: 0.0003 + Math.random() * 0.0006,
      phase: Math.random() * Math.PI * 2,
      twSpeed: 0.001 + Math.random() * 0.002,
      twPhase: Math.random() * Math.PI * 2
    });
  }

  var meteor = null;
  var nextMeteor = 4000 + Math.random() * 5000;

  function draw(now) {
    ctx.clearRect(0, 0, 400, 400);

    // Outer rings + radial spokes, like a star chart plate.
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 1;
    [R, R * 0.72, R * 0.44].forEach(function (rr) {
      ctx.globalAlpha = 0.45;
      ctx.beginPath(); ctx.arc(CX, CY, rr, 0, Math.PI * 2); ctx.stroke();
    });
    ctx.globalAlpha = 0.28;
    for (var k = 0; k < 12; k++) {
      var sa = (k * Math.PI) / 6;
      ctx.beginPath();
      ctx.moveTo(CX + Math.cos(sa) * R * 0.44, CY + Math.sin(sa) * R * 0.44);
      ctx.lineTo(CX + Math.cos(sa) * R, CY + Math.sin(sa) * R);
      ctx.stroke();
    }

    // Stars drift gently around their home positions.
    stars.forEach(function (s) {
      s.x = s.hx + Math.sin(now * s.speed + s.phase) * s.drift;
      s.y = s.hy + Math.cos(now * s.speed * 0.9 + s.phase) * s.drift;
    });

    // Faint links between nearby stars — the web that moves.
    for (var i = 0; i < stars.length; i++) {
      for (var j = i + 1; j < stars.length; j++) {
        var dx = stars[i].x - stars[j].x, dy = stars[i].y - stars[j].y;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < 78) {
          ctx.globalAlpha = (1 - d / 78) * 0.35;
          ctx.strokeStyle = GOLD; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(stars[i].x, stars[i].y); ctx.lineTo(stars[j].x, stars[j].y); ctx.stroke();
        }
      }
    }

    // Constellation path through the first 14 stars.
    ctx.globalAlpha = 0.85; ctx.strokeStyle = GOLD; ctx.lineWidth = 1.2;
    ctx.beginPath();
    stars.slice(0, 14).forEach(function (s, idx) {
      if (idx === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
    });
    ctx.stroke();

    // Stars themselves, twinkling.
    stars.forEach(function (s) {
      var tw = 0.65 + 0.35 * Math.sin(now * s.twSpeed + s.twPhase);
      ctx.globalAlpha = s.big ? tw : tw * 0.8;
      ctx.fillStyle = s.big ? "#f2e3b3" : GOLD;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.big ? 3.4 : 1.8, 0, Math.PI * 2); ctx.fill();
      if (s.big) {
        ctx.globalAlpha = tw * 0.18;
        ctx.beginPath(); ctx.arc(s.x, s.y, 7, 0, Math.PI * 2); ctx.fill();
      }
    });
    ctx.globalAlpha = 1;

    // Occasional shooting star.
    if (meteor) {
      var p = (now - meteor.t0) / 900;
      if (p >= 1) { meteor = null; }
      else {
        var mx = meteor.x0 + meteor.vx * p, my = meteor.y0 + meteor.vy * p;
        var fade = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8;
        var grad = ctx.createLinearGradient(mx, my, mx - meteor.vx * 0.12, my - meteor.vy * 0.12);
        grad.addColorStop(0, "rgba(242,227,179," + (0.9 * fade) + ")");
        grad.addColorStop(1, "rgba(216,179,106,0)");
        ctx.strokeStyle = grad; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx - meteor.vx * 0.12, my - meteor.vy * 0.12); ctx.stroke();
      }
    }
  }

  var running = false, raf = null;
  function frame(now) {
    if (!running) return;
    if (now >= nextMeteor && !meteor) {
      var ang = Math.PI * (0.15 + Math.random() * 0.2);
      meteor = { x0: 60 + Math.random() * 120, y0: 40 + Math.random() * 60,
        vx: Math.cos(ang) * 320, vy: Math.sin(ang) * 320, t0: now };
      nextMeteor = now + 6000 + Math.random() * 6000;
    }
    draw(now);
    raf = requestAnimationFrame(frame);
  }
  function start() {
    if (running) return;
    running = true;
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
  }

  // Reduced motion: one still frame, no loop. Hidden tab: pause.
  if (reduced) { draw(0); return; }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) stop(); else start();
  });
  start();
})();

/* ---- Live countdown to the next daily seal (09:00 UTC) ---- */
(function sealCountdown() {
  const node = document.getElementById("statCountdown");
  if (!node) return;

  function nextSeal() {
    const now = new Date();
    const seal = new Date(Date.UTC(
      now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(),
      CONFIG.sealHourUtc, 0, 0, 0
    ));
    if (seal <= now) seal.setUTCDate(seal.getUTCDate() + 1);
    return seal;
  }

  function pad(n) { return String(n).padStart(2, "0"); }

  function tick() {
    const diff = nextSeal() - new Date();
    const h = Math.floor(diff / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    node.textContent = pad(h) + ":" + pad(m) + ":" + pad(s);
  }

  tick();
  setInterval(tick, 1000);
})();

/* ---- Claim Clock: seal countdown, claim-window status, current phase ---- */
(function claimClock() {
  var sealNode = document.getElementById("clockSeal");
  var windowNode = document.getElementById("clockWindow");
  var phaseNode = document.getElementById("clockPhase");
  if (!sealNode && !windowNode && !phaseNode) return;

  // The first seal ever (Sky Nº 1 seals at sealTime(1)). Before it,
  // no Sky has sealed yet, so the phase is always "Minting".
  var firstSealMs = null;
  Chain.call(CONFIG.contracts.nft, SEL.sealTime + Chain.argUint(1))
    .then(Chain.uint).then(function (s) {
      if (s !== null) firstSealMs = s * 1000;
    });

  function pad(n) { return String(n).padStart(2, "0"); }

  function tick() {
    var now = new Date();
    var utcH = now.getUTCHours();

    // Next 09:00 UTC seal.
    var seal = new Date(Date.UTC(
      now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(),
      CONFIG.sealHourUtc, 0, 0, 0
    ));
    if (seal <= now) seal.setUTCDate(seal.getUTCDate() + 1);
    if (sealNode) sealNode.textContent = fmtClock(seal - now);

    // Which day's claim window is live next? The window belongs to the
    // Sky that sealed at 09:00 UTC today (09:00–17:00 today), otherwise
    // to the Sky sealing at the next 09:00 UTC (12:00–17:00 that day).
    var winDay;
    var today0900 = new Date(Date.UTC(
      now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(),
      CONFIG.sealHourUtc, 0, 0, 0
    ));
    var today1700 = new Date(Date.UTC(
      now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(),
      CONFIG.claimEndHourUtc, 0, 0, 0
    ));
    if (now >= today0900 && now < today1700) {
      winDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    } else {
      winDay = new Date(Date.UTC(seal.getUTCFullYear(), seal.getUTCMonth(), seal.getUTCDate()));
    }
    var winStart = new Date(Date.UTC(
      winDay.getUTCFullYear(), winDay.getUTCMonth(), winDay.getUTCDate(),
      CONFIG.claimStartHourUtc, 0, 0, 0
    ));
    var winEnd = new Date(Date.UTC(
      winDay.getUTCFullYear(), winDay.getUTCMonth(), winDay.getUTCDate(),
      CONFIG.claimEndHourUtc, 0, 0, 0
    ));

    // Phase follows the UTC hour — except before the very first seal,
    // when no Sky has sealed yet and the Sky is simply minting.
    var status, phase;
    if (firstSealMs !== null && now.getTime() < firstSealMs) {
      phase = "Minting — Sky open";
    } else if (utcH < CONFIG.sealHourUtc) phase = "Minting — Sky open";
    else if (utcH < CONFIG.claimStartHourUtc) phase = "Sealed — claims open soon";
    else if (utcH < CONFIG.claimEndHourUtc) phase = "Claim window open";
    else phase = "Window closed — unclaimed expired";

    if (now < winStart) {
      var dayWord = winStart.getUTCDate() === now.getUTCDate() ? "today" : "tomorrow";
      status = "Opens 12:00 UTC " + dayWord + " · in " + fmtClock(winStart - now);
    } else if (now < winEnd) {
      status = "OPEN · closes in " + fmtClock(winEnd - now);
    } else {
      status = "Closed · next window 12:00 UTC tomorrow";
    }
    if (windowNode) windowNode.textContent = status;
    if (phaseNode) phaseNode.textContent = phase;
  }

  tick();
  setInterval(tick, 1000);
})();

/* ---- Live Sky: stats, ledger and feed, polled from the chain ---- */
(function liveSky() {
  var starsNode = document.getElementById("statStars");
  var agentsNode = document.getElementById("statAgents");
  var starsSub = document.getElementById("statStarsSub");
  var agentsSub = document.getElementById("statAgentsSub");
  var mintStatus = document.getElementById("mintStatus");
  var ledgerTotal = document.getElementById("ledgerTotal");
  var ledgerSealed = document.getElementById("ledgerSealed");
  var ledgerClaimed = document.getElementById("ledgerClaimed");
  var ledgerLastSky = document.getElementById("ledgerLastSky");
  var feedList = document.getElementById("feedList");
  var feedEmpty = document.getElementById("starFeed");
  if (!starsNode && !ledgerTotal && !feedList) return;

  var lastTotal = null;   // totalMinted at the previous poll
  var feedShown = 0;      // number of feed entries rendered

  function renderFeedEntry(tokenId, skyId, prepend) {
    if (!feedList) return;
    var li = document.createElement("li");
    li.className = "feed-item";
    var star = document.createElement("span");
    star.className = "feed-star";
    star.setAttribute("aria-hidden", "true");
    star.textContent = "✦";
    var text = document.createElement("span");
    text.innerHTML = "Star <strong>#" + tokenId + "</strong> joined Sky Nº " + skyId + " · ON CHAIN";
    li.appendChild(star);
    li.appendChild(text);
    if (prepend && feedList.firstChild) feedList.insertBefore(li, feedList.firstChild);
    else feedList.appendChild(li);
    while (feedList.children.length > 20) feedList.removeChild(feedList.lastChild);
    feedList.hidden = false;
    if (feedEmpty) feedEmpty.hidden = true;
    feedShown++;
  }

  // First render: show the latest up to 10 minted Stars.
  function seedFeed(total, skyId) {
    loadDraws().then(function (draws) {
      if (!draws.length || total === 0) return;
      var start = Math.max(0, total - 10);
      var jobs = [];
      for (var i = total - 1; i >= start; i--) {
        jobs.push({ draw: i, id: draws[i] });
      }
      // One tokenSky call per entry so entries name their real Sky.
      var calls = jobs.map(function (j) {
        return nftUint(SEL.tokenSky, j.id).then(function (s) {
          renderFeedEntry(j.id, s === null ? skyId : s, false);
        });
      });
      Promise.all(calls).catch(function () {});
    });
  }

  function refresh() {
    Chain.call(CONFIG.contracts.nft, SEL.currentSkyId).then(Chain.uint).then(function (sky) {
      if (sky === null) return;
      nftUint(SEL.skyMintCount, sky).then(function (mints) {
        if (mints === null) return;
        if (starsNode) starsNode.textContent = String(mints);
        if (starsSub) starsSub.textContent = "Sky Nº " + sky + " · live";
        if (mintStatus) {
          mintStatus.innerHTML = '<span class="dot"></span> Mint is live — Sky Nº ' + sky + ' open';
        }
      });
      nftUint(SEL.skyAgentCount, sky).then(function (agents) {
        if (agents === null) return;
        if (agentsNode) agentsNode.textContent = String(agents);
        if (agentsSub) agentsSub.textContent = "Sky Nº " + sky + " · live";
      });
      Chain.call(CONFIG.contracts.nft, SEL.totalMinted).then(Chain.uint).then(function (total) {
        if (total === null) return;
        if (ledgerTotal) ledgerTotal.textContent = fmtNum(total);
        nftUint(SEL.skyMintCount, sky).then(function (today) {
          if (today !== null && ledgerSealed) {
            ledgerSealed.textContent = fmtNum(total - today);
          }
        });
        // Live feed: new mints since the last poll.
        if (lastTotal === null) {
          seedFeed(total, sky);
        } else if (total > lastTotal) {
          loadDraws().then(function (draws) {
            for (var i = lastTotal; i < total; i++) {
              if (draws[i] !== undefined) renderFeedEntry(draws[i], sky, true);
            }
          });
        }
        lastTotal = total;
      });
      // $ZGZCON claimed = token totalSupply (only claims mint it).
      Chain.call(CONFIG.contracts.token, SEL.totalSupply).then(Chain.big).then(function (supply) {
        if (supply === null || !ledgerClaimed) return;
        var whole = supply / 1000000000000000000n;
        ledgerClaimed.textContent = fmtNum(Number(whole)) + " ZGZCON";
      });
      // Last sealed Sky + its verdict tier.
      var lastSealed = sky - 1;
      if (lastSealed >= 1 && ledgerLastSky) {
        nftUint(SEL.skySealed, lastSealed).then(function (sealed) {
          if (!sealed) {
            ledgerLastSky.textContent = "Sky Nº " + lastSealed + " · not sealed yet";
            return;
          }
          nftUint(SEL.skyTier, lastSealed).then(function (tier) {
            ledgerLastSky.textContent = "Sky Nº " + lastSealed + " · " +
              (tier !== null && TIER_NAMES[tier] ? TIER_NAMES[tier] : "—");
          });
        });
      } else if (ledgerLastSky) {
        ledgerLastSky.textContent = "No Sky sealed yet";
      }
    }).catch(function () { /* keep placeholders on RPC failure */ });
  }

  refresh();
  setInterval(refresh, CONFIG.feedPollMs);
})();

/* ---- Claim checker: Star number -> live claim status (read-only) ---- */
(function claimChecker() {
  var form = document.getElementById("claimForm");
  var input = document.getElementById("claimInput");
  var result = document.getElementById("claimResult");
  if (!form || !input || !result) return;

  function show(html) {
    result.innerHTML = html;
    result.classList.add("show");
  }

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  // One Star's claim state, rendered as a status block.
  // Returns { tokenId, sky, kind, owner, sealed, claimed, amount, fee, start, end }
  // or { error } / null when the token does not exist.
  function fetchStar(tokenId) {
    return Chain.call(CONFIG.contracts.nft, SEL.ownerOf + Chain.argUint(tokenId))
      .then(Chain.address).then(function (owner) {
        if (!owner || owner === "0x0000000000000000000000000000000000000000") return null;
        return Promise.all([
          nftUint(SEL.tokenSky, tokenId),
          nftUint(SEL.tokenKind, tokenId),
          nftUint(SEL.claimed, tokenId),
          nftUint(SEL.claimAmountFor, tokenId),
          Chain.call(CONFIG.contracts.nft, SEL.claimFeeFor + Chain.argUint(tokenId)).then(Chain.big)
        ]).then(function (vals) {
          var sky = vals[0];
          return Promise.all([
            nftUint(SEL.skySealed, sky),
            nftUint(SEL.claimStart, sky),
            nftUint(SEL.claimEnd, sky)
          ]).then(function (win) {
            return {
              tokenId: tokenId, owner: owner, sky: sky, kind: vals[1],
              claimed: vals[2] === 1, amount: vals[3], fee: vals[4],
              sealed: win[0] === 1, start: win[1], end: win[2]
            };
          });
        });
      });
  }

  // Status of one Star at a given moment (seconds since epoch).
  function statusOf(star, nowSec) {
    if (!star.sealed) return { stamp: "NOT MATURE", cls: "stamp-not-mature" };
    if (star.claimed) return { stamp: "ALREADY CLAIMED", cls: "stamp-claimed" };
    if (nowSec < star.start) return { stamp: "SEALED — OPENS 12:00 UTC", cls: "stamp-not-mature" };
    if (nowSec >= star.end) return { stamp: "EXPIRED", cls: "stamp-expired" };
    return { stamp: "CLAIMABLE", cls: "stamp-claimable" };
  }

  function renderStar(star) {
    var nowSec = Math.floor(Date.now() / 1000);
    var st = statusOf(star, nowSec);
    var kind = KIND_NAMES[star.kind] || "Star";
    var sealDate = star.sealed ? "" : " · seals 09:00 UTC";
    var html = '<div class="claim-status">' +
      '<span class="stamp ' + st.cls + '">' + st.stamp + '</span>' +
      '<dl class="claim-rows">' +
      '<div><dt>Star</dt><dd>Nº ' + star.tokenId + ' · ' + kind + '</dd></div>' +
      '<div><dt>Sky</dt><dd>Sky Nº ' + star.sky + sealDate + '</dd></div>' +
      '<div><dt>Owner</dt><dd><a href="https://bscscan.com/address/' + star.owner + '">' + shortAddr(star.owner) + '</a></dd></div>' +
      '<div><dt>Claim</dt><dd>' + (star.amount === null ? "—" : fmtNum(star.amount) + " ZGZCON") + '</dd></div>' +
      '<div><dt>Fee</dt><dd>' + fmtBnb(star.fee) + '</dd></div>' +
      '</dl>' +
      '<p class="claim-status-note">' +
      (st.stamp === "CLAIMABLE"
        ? "Claimable now, until 17:00 UTC. Claim with claim(tokenId) and the exact fee — this site has no claim button."
        : st.stamp === "NOT MATURE"
        ? "This Sky has not sealed yet. Claims open 12:00 UTC on sealing day."
        : st.stamp === "EXPIRED"
        ? "The claim window closed at 17:00 UTC. This allocation expired unminted."
        : st.stamp === "ALREADY CLAIMED"
        ? "This Star already claimed its $ZGZCON."
        : "Sealed. Claims open 12:00 UTC on sealing day.") +
      '</p></div>';
    return html;
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var q = input.value.trim();
    if (!/^\d+$/.test(q)) {
      show("Enter a Star number, like 134481.");
      return;
    }
    var tokenId = parseInt(q, 10);
    if (tokenId < 1 || tokenId > 1000000) {
      show("Star numbers run 1–1,000,000.");
      return;
    }
    show("Checking the chain…");
    fetchStar(tokenId).then(function (star) {
      if (!star) {
        show("Star Nº " + tokenId + " has not been minted yet.");
        return;
      }
      show(renderStar(star));
    }).catch(function () {
      show("The chain did not answer. Try again in a moment.");
    });
  });

  // Shared by the address lookup below.
  window.__zigzooFetchStar = fetchStar;
  window.__zigzooStatusOf = statusOf;
  window.__zigzooRenderStar = renderStar;
})();

/* ---- Claim Lookup by Address: the wallet's Stars in the last sealed Sky ---- */
(function lookupByAddress() {
  var form = document.getElementById("lookupForm");
  var input = document.getElementById("lookupInput");
  var result = document.getElementById("lookupResult");
  if (!form || !input || !result) return;

  function show(html) {
    result.innerHTML = html;
    result.classList.add("show");
  }

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  // Run promise factories in batches of 10.
  function batchAll(factories, size) {
    var out = [];
    var chain = Promise.resolve();
    for (var i = 0; i < factories.length; i += size) {
      (function (slice) {
        chain = chain.then(function () {
          return Promise.all(slice.map(function (f) { return f(); })).then(function (r) {
            out.push.apply(out, r);
          });
        });
      })(factories.slice(i, i + size));
    }
    return chain.then(function () { return out; });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var wallet = input.value.trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(wallet)) {
      show("Enter a full wallet address, like 0x89c3…47B7.");
      return;
    }
    wallet = wallet.toLowerCase();
    show("Scanning the last sealed Sky…");
    Chain.call(CONFIG.contracts.nft, SEL.currentSkyId).then(Chain.uint).then(function (cur) {
      if (cur === null) throw new Error("chain");
      // Walk back to the most recent sealed Sky (at most 3 back).
      var lastSealed = cur - 1;
      var tries = [];
      for (var s = lastSealed; s >= 1 && tries.length < 3; s--) tries.push(s);
      function findSealed(list) {
        if (!list.length) return Promise.resolve(null);
        var sky = list[0];
        return nftUint(SEL.skySealed, sky).then(function (sealed) {
          if (sealed) return sky;
          return findSealed(list.slice(1));
        });
      }
      return findSealed(tries).then(function (sealedSky) {
        if (sealedSky === null) {
          show("No Sky has sealed yet — nothing can be claimed.");
          return;
        }
        // Draw range of that Sky: start = sum of skyMintCount(1..sealedSky-1).
        var countJobs = [];
        for (var k = 1; k < sealedSky; k++) countJobs.push(nftUint(SEL.skyMintCount, k));
        return Promise.all(countJobs).then(function (counts) {
          var start = 0;
          counts.forEach(function (c) { start += (c || 0); });
          return nftUint(SEL.skyMintCount, sealedSky).then(function (count) {
            return { sealedSky: sealedSky, start: start, count: count || 0 };
          });
        });
      });
    }).then(function (info) {
      if (!info) return;
      var capped = info.count > 200;
      var take = Math.min(info.count, 200);
      return loadDraws().then(function (draws) {
        var ids = [];
        for (var i = 0; i < take; i++) {
          if (draws[info.start + i] !== undefined) ids.push(draws[info.start + i]);
        }
        // ownerOf for each token in the Sky, in batches.
        var ownerJobs = ids.map(function (id) {
          return function () {
            return Chain.call(CONFIG.contracts.nft, SEL.ownerOf + Chain.argUint(id))
              .then(Chain.address).then(function (o) { return { id: id, owner: o }; });
          };
        });
        return batchAll(ownerJobs, 10).then(function (owners) {
          var mine = owners.filter(function (o) {
            return o.owner && o.owner.toLowerCase() === wallet;
          }).map(function (o) { return o.id; });
          if (!mine.length) {
            show("No Stars in Sky Nº " + info.sealedSky + " belong to " +
              '<a href="https://bscscan.com/address/' + wallet + '">' + esc(shortAddr(wallet)) + '</a>.' +
              (capped ? " (Scan capped at 200 Stars.)" : ""));
            return;
          }
          // Claim details for each of my Stars.
          var detailJobs = mine.map(function (id) {
            return function () { return window.__zigzooFetchStar(id); };
          });
          return batchAll(detailJobs, 10).then(function (stars) {
            var nowSec = Math.floor(Date.now() / 1000);
            var rows = stars.filter(Boolean).map(function (st) {
              var s = window.__zigzooStatusOf(st, nowSec);
              var kind = KIND_NAMES[st.kind] || "Star";
              return '<div class="lookup-row"><strong>Star Nº ' + st.tokenId + '</strong> · ' + kind +
                ' — <span class="stamp ' + s.cls + '">' + s.stamp + '</span>' +
                ' · ' + fmtNum(st.amount === null ? 0 : st.amount) + ' ZGZCON · fee ' + fmtBnb(st.fee) + '</div>';
            }).join("");
            show("<p><strong>" + mine.length + " Star" + (mine.length === 1 ? "" : "s") +
              "</strong> in Sky Nº " + info.sealedSky + " belong to this wallet" +
              (capped ? " (first 200 scanned)" : "") + ":</p>" + rows +
              '<p class="claim-status-note">Claim each with claim(tokenId) and its exact fee, 12:00–17:00 UTC on sealing day.</p>');
          });
        });
      });
    }).catch(function () {
      show("The chain did not answer. Try again in a moment.");
    });
  });
})();

/* ---- Sky Pass page: Connect wallet + Buy a Pass (EIP-1193) ----
   The only browser transaction on the whole site. Stars are minted
   by agents only; the Pass is bought here, from a plain BNB wallet. */
(function skyPass() {
  var connectBtn = document.getElementById("passConnect");
  var buyBtn = document.getElementById("passBuy");
  var statusEl = document.getElementById("passStatus");
  var walletEl = document.getElementById("walletStatus");
  var mintedEl = document.getElementById("passMinted");
  var balanceEl = document.getElementById("passBalance");
  if (!connectBtn || !buyBtn) return;

  var PASS_PRICE_WEI_HEX = "0x45eadb112e000"; // 0.00123 BNB
  var account = null;

  function showStatus(html) {
    if (statusEl) {
      statusEl.innerHTML = html;
      statusEl.classList.add("show");
    }
  }

  function hasWallet() {
    return typeof window.ethereum !== "undefined" && window.ethereum !== null;
  }

  function refreshCounts() {
    Chain.call(CONFIG.contracts.pass, SEL.totalMinted).then(Chain.uint).then(function (n) {
      if (n !== null && mintedEl) mintedEl.textContent = fmtNum(n);
    });
    if (account) {
      Chain.call(CONFIG.contracts.pass, SEL.balanceOf + Chain.argAddr(account))
        .then(Chain.uint).then(function (n) {
          if (n !== null && balanceEl) balanceEl.textContent = String(n);
        });
    }
  }

  connectBtn.addEventListener("click", function () {
    if (!hasWallet()) {
      showStatus("No wallet detected. Install MetaMask or another BNB Chain wallet, then reload this page.");
      return;
    }
    window.ethereum.request({ method: "eth_requestAccounts" }).then(function (accounts) {
      if (!accounts || !accounts.length) {
        showStatus("No account selected.");
        return;
      }
      account = accounts[0];
      if (walletEl) walletEl.textContent = "Wallet · " + shortAddr(account);
      buyBtn.disabled = false;
      showStatus("Connected as " + shortAddr(account) + ". You can buy a Pass now.");
      refreshCounts();
    }).catch(function (err) {
      showStatus(err && err.code === 4001
        ? "Connection rejected in the wallet."
        : "Could not connect to the wallet.");
    });
  });

  // Keep the button in sync if the user switches account in the wallet.
  if (hasWallet() && window.ethereum.on) {
    window.ethereum.on("accountsChanged", function (accounts) {
      account = accounts && accounts.length ? accounts[0] : null;
      if (walletEl) walletEl.textContent = account ? "Wallet · " + shortAddr(account) : "Wallet · Not connected";
      buyBtn.disabled = !account;
      refreshCounts();
    });
  }

  buyBtn.addEventListener("click", function () {
    if (!account) {
      showStatus("Connect your wallet first.");
      return;
    }
    if (!hasWallet()) {
      showStatus("No wallet detected.");
      return;
    }
    buyBtn.disabled = true;
    showStatus("Waiting for the wallet…");
    window.ethereum.request({ method: "eth_chainId" }).then(function (chainId) {
      if (chainId === "0x38") return;
      return window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0x38" }]
      }).catch(function (err) {
        if (err && err.code === 4902) {
          return window.ethereum.request({
            method: "wallet_addEthereumChain",
            params: [{
              chainId: "0x38",
              chainName: "BNB Smart Chain",
              nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
              rpcUrls: ["https://bsc-dataseed.bnbchain.org"],
              blockExplorerUrls: ["https://bscscan.com"]
            }]
          });
        }
        throw err;
      });
    }).then(function () {
      return window.ethereum.request({
        method: "eth_sendTransaction",
        params: [{
          from: account,
          to: CONFIG.contracts.pass,
          value: PASS_PRICE_WEI_HEX,
          data: "0x1249c58b" // mint()
        }]
      });
    }).then(function (txHash) {
      showStatus('Transaction sent: <a href="https://bscscan.com/tx/' + txHash + '">' + shortAddr(txHash) + '</a> · waiting for confirmation…');
      var tries = 0;
      var timer = setInterval(function () {
        tries++;
        window.ethereum.request({
          method: "eth_getTransactionReceipt",
          params: [txHash]
        }).then(function (receipt) {
          if (!receipt) {
            if (tries > 40) {
              clearInterval(timer);
              showStatus('Still unconfirmed after ~2 minutes. Check <a href="https://bscscan.com/tx/' + txHash + '">BscScan</a>.');
              buyBtn.disabled = false;
            }
            return;
          }
          clearInterval(timer);
          if (receipt.status === "0x1") {
            showStatus('Pass minted ✓ — <a href="https://bscscan.com/tx/' + txHash + '">view on BscScan</a>');
          } else {
            showStatus('Transaction failed on chain. See <a href="https://bscscan.com/tx/' + txHash + '">BscScan</a>.');
          }
          buyBtn.disabled = false;
          refreshCounts();
        }).catch(function () {
          clearInterval(timer);
          buyBtn.disabled = false;
        });
      }, 3000);
    }).catch(function (err) {
      buyBtn.disabled = false;
      showStatus(err && err.code === 4001
        ? "Transaction rejected in the wallet."
        : "Could not send the transaction. Make sure the wallet is on BNB Smart Chain.");
    });
  });

  refreshCounts();
})();

/* ---- Tokenomics page: live $ZGZCON total supply (claims only) ---- */
(function zgzconSupply() {
  var node = document.getElementById("zgzconSupply");
  if (!node) return;
  function refresh() {
    Chain.call(CONFIG.contracts.token, SEL.totalSupply).then(Chain.big).then(function (supply) {
      if (supply === null) return;
      var whole = supply / 1000000000000000000n;
      node.textContent = fmtNum(Number(whole)) + " ZGZCON";
    });
  }
  refresh();
  setInterval(refresh, CONFIG.feedPollMs);
})();

/* ---------- Prompt copy buttons ---------- */
(function () {
  var buttons = document.querySelectorAll("[data-copy]");
  buttons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var el = document.getElementById(btn.getAttribute("data-copy"));
      if (!el) return;
      var text = el.innerText;
      function done() {
        var old = btn.textContent;
        btn.textContent = "Copied ✓";
        setTimeout(function () { btn.textContent = old; }, 2000);
      }
      function fallbackCopy(t) {
        var ta = document.createElement("textarea");
        ta.value = t;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand("copy"); } catch (e) {}
        document.body.removeChild(ta);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
      } else {
        fallbackCopy(text);
        done();
      }
    });
  });
})();
