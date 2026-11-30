/* Zigzoo Constellation — site logic
   Vault + Star NFT deployed and BscScan-verified 1 Dec 2026.
   $ZGZCON token and Sky Pass still to deploy. */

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

/* ---- CONFIG: vault + Star NFT + token live; pass pending ---- */
const CONFIG = {
  chainId: 56, // BNB Chain
  rpcUrl: "https://bsc-dataseed.bnbchain.org",
  contracts: {
    nft: "0xa02E4aD55053d840c0fBc98A65133f0077da7196",   // Star NFT (ERC-721)
    token: "0xCb3d6ae1317d2E7659baEd6419E5Dfb86d729175", // $ZGZCON
    pass: null,  // Sky Pass
    vault: "0x06Dd7333207Ad9F879eF9d405AfEE02641Ede688"  // Project vault (owner + revenue)
  },
  sealHourUtc: 9,       // Sky seals daily at 09:00 UTC
  claimStartHourUtc: 12,
  claimEndHourUtc: 17,  // unclaimed burns at 17:00 UTC
  feedPollMs: 20000     // live feed polls the chain every 20s (once live)
};

/* ---- Golden-angle constellation chart (Fig. 1) ---- */
(function drawSky() {
  const svg = document.getElementById("skySvg");
  if (!svg) return;
  const NS = "http://www.w3.org/2000/svg";
  const CX = 200, CY = 200, R = 186;
  const GOLD = "#d8b36a";

  function el(name, attrs) {
    const n = document.createElementNS(NS, name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    svg.appendChild(n);
    return n;
  }

  // Outer rings + radial spokes, like a star chart plate.
  [R, R * 0.72, R * 0.44].forEach(function (r) {
    el("circle", { cx: CX, cy: CY, r: r, fill: "none", stroke: GOLD, "stroke-opacity": 0.45, "stroke-width": 1 });
  });
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    el("line", {
      x1: CX + Math.cos(a) * R * 0.44, y1: CY + Math.sin(a) * R * 0.44,
      x2: CX + Math.cos(a) * R, y2: CY + Math.sin(a) * R,
      stroke: GOLD, "stroke-opacity": 0.28, "stroke-width": 1
    });
  }

  // Stars placed by the golden angle (137.508°), phyllotaxis pattern.
  const golden = 137.508 * (Math.PI / 180);
  const pts = [];
  const N = 26;
  for (let i = 0; i < N; i++) {
    const r = Math.sqrt((i + 0.5) / N) * R * 0.92;
    const a = i * golden;
    pts.push([CX + Math.cos(a) * r, CY + Math.sin(a) * r]);
  }

  // Connect a subset into one constellation figure.
  const path = pts.slice(0, 14).map(function (p, i) {
    return (i === 0 ? "M" : "L") + p[0].toFixed(1) + " " + p[1].toFixed(1);
  }).join(" ");
  el("path", { d: path, fill: "none", stroke: GOLD, "stroke-opacity": 0.85, "stroke-width": 1.2 });

  // Stars themselves.
  pts.forEach(function (p, i) {
    const big = i < 14;
    el("circle", {
      cx: p[0].toFixed(1), cy: p[1].toFixed(1),
      r: big ? 3.4 : 1.8,
      fill: big ? "#f2e3b3" : GOLD,
      "fill-opacity": big ? 1 : 0.8
    });
  });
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

/* ---- Live Sky stats (Stars today / Agents today, read from the chain) ---- */
(function liveStats() {
  const starsNode = document.getElementById("statStars");
  const agentsNode = document.getElementById("statAgents");
  const starsSub = document.getElementById("statStarsSub");
  const agentsSub = document.getElementById("statAgentsSub");
  if (!starsNode || !agentsNode) return;

  var SEL_SKY = "0x52faf200";          // currentSkyId()
  var SEL_MINTS = "0x69b79f9e";        // skyMintCount(uint256)
  var SEL_AGENTS = "0xdbfd51bc";       // skyAgentCount(uint256)

  function argUint(n) {
    return ("00000000000000000000000000000000000000000000000000000000" + n.toString(16)).slice(-64);
  }

  function call(data) {
    return fetch(CONFIG.rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call",
        params: [{ to: CONFIG.contracts.nft, data: data }, "latest"] })
    }).then(function (r) { return r.json(); })
      .then(function (j) { return j.result ? parseInt(j.result, 16) : null; });
  }

  function refresh() {
    call(SEL_SKY).then(function (sky) {
      if (sky === null) return;
      call(SEL_MINTS + argUint(sky)).then(function (mints) {
        if (mints === null) return;
        starsNode.textContent = String(mints);
        if (starsSub) starsSub.textContent = "Sky Nº " + sky + " · live";
      });
      call(SEL_AGENTS + argUint(sky)).then(function (agents) {
        if (agents === null) return;
        agentsNode.textContent = String(agents);
        if (agentsSub) agentsSub.textContent = "Sky Nº " + sky + " · live";
      });
    }).catch(function () { /* keep the placeholder on RPC failure */ });
  }

  refresh();
  setInterval(refresh, CONFIG.feedPollMs);
})();

/* ---- Claim checker (placeholder until contracts are live) ---- */
(function claimChecker() {
  const form = document.getElementById("claimForm");
  const input = document.getElementById("claimInput");
  const result = document.getElementById("claimResult");
  if (!form || !input || !result) return;

  function show(msg) {
    result.textContent = msg;
    result.classList.add("show");
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) {
      show("Enter a Star number or a wallet address first.");
      return;
    }
    const isStarNo = /^\d+$/.test(q);
    const isAddress = /^0x[0-9a-fA-F]{40}$/.test(q);
    if (!isStarNo && !isAddress) {
      show("That does not look like a Star number or a wallet address. Try a number like 42, or a full 0x address.");
      return;
    }
    if (!CONFIG.contracts.nft) {
      show(
        "Claims are not live yet — contracts are not deployed. " +
        "Once mint opens, this checker will read " +
        (isStarNo ? "Star Nº " + q : "that wallet") +
        " from the chain and show its claim here."
      );
      return;
    }
    // Live wiring goes here once CONFIG.contracts.nft is set.
    show("Checking the chain… (live wiring not connected yet.)");
  });
})();

/* ---- Live Star feed (placeholder until contracts are live) ---- */
(function starFeed() {
  const feed = document.getElementById("starFeed");
  if (!feed || CONFIG.contracts.nft) return;
  // Once CONFIG.contracts.nft is set, poll the chain every
  // CONFIG.feedPollMs and render minted Stars here.
})();
