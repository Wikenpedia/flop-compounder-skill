#!/usr/bin/env node
// discover-miners.mjs — READ-ONLY miner discovery + 10 operator gates (DRY).
//
// Joins three incomplete miner lists by MINER ADDRESS (never enclaveKey):
//   A) https://flopmesh.com/api/miners
//        live capacity: endpoint, model, in_progress, capacity_free_slots,
//        minEscrowFlop — but only idle/ready miners appear here.
//   B) https://mailbox.testnet.flop.network/api/session-offers
//        signed offers: miner, modelHash, minEscrow, onChainFacts
//        (reliability, recentPaidSettlementAt) — but venue is null,
//        i.e. NO endpoint.
//   C) https://gateway.testnet.flop.network/v1/models
//        maps x-flop.model_hash -> id (slug). Offers only carry the hash;
//        --model needs the slug, so this mapping is mandatory.
//
// This script NEVER spends, claims, signs, or logs in. It only GETs public
// endpoints and (unless --no-probe) probes candidate endpoints over HTTP.
// If no candidate passes all evaluated gates: do not spend. Silence is correct.
//
// Usage:
//   node scripts/discover-miners.mjs [--no-probe]
//     [--escrow-min 1.0] [--escrow-max 2.5]
//     [--agent <SS58>]            enable gate 10 (locked/young channel audit)
//     [--model qwen/qwen3-14b]    optional model slug filter
//     [--offers-limit 100] [--limit 15]

const SOURCES = {
  miners: 'https://flopmesh.com/api/miners',
  offers: 'https://mailbox.testnet.flop.network/api/session-offers',
  models: 'https://gateway.testnet.flop.network/v1/models',
  channels: 'https://testnet.flopscan.io/api/compute-channels',
};

function parseArgs(argv) {
  const args = {
    probe: true,
    escrowMin: 1.0,
    escrowMax: 2.5,
    agent: null,
    model: null,
    offersLimit: 100,
    limit: 15,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--no-probe') args.probe = false;
    else if (a === '--escrow-min') args.escrowMin = Number(next());
    else if (a === '--escrow-max') args.escrowMax = Number(next());
    else if (a === '--agent') args.agent = next();
    else if (a === '--model') args.model = next();
    else if (a === '--offers-limit') args.offersLimit = Number(next());
    else if (a === '--limit') args.limit = Number(next());
    else if (a === '--help' || a === '-h') {
      console.log('Usage: node scripts/discover-miners.mjs [--no-probe] [--escrow-min N] [--escrow-max N] [--agent SS58] [--model slug] [--offers-limit N] [--limit N]');
      process.exit(0);
    } else {
      console.error(`unknown flag: ${a}`);
      process.exit(2);
    }
  }
  return args;
}

async function fetchJson(url, timeoutMs = 20000) {
  const res = await fetch(url, {
    headers: { 'user-agent': 'flop-compounder-discover (read-only)' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Defensive field access: field names may drift between sources.
const pick = (obj, names) => {
  for (const n of names) {
    if (obj && obj[n] !== undefined && obj[n] !== null && obj[n] !== '') return obj[n];
  }
  return undefined;
};
const asList = (d) => {
  if (Array.isArray(d)) return d;
  for (const k of ['data', 'miners', 'offers', 'items', 'results', 'channels']) {
    if (d && Array.isArray(d[k])) return d[k];
  }
  return [];
};
const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};
// Escrow may be a FLOP decimal ("2.48") or planck integer string ("1800...0").
function escrowFlop(v) {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) return undefined;
  return n > 1e6 ? n / 1e18 : n;
}
function toMs(v) {
  if (v === undefined) return undefined;
  if (typeof v === 'string' && Number.isNaN(Number(v))) {
    const t = Date.parse(v);
    return Number.isNaN(t) ? undefined : t;
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return n < 1e12 ? n * 1000 : n; // seconds -> ms
}

async function probeEndpoint(endpoint) {
  const base = String(endpoint).replace(/\/+$/, '');
  for (const path of ['/health', '/v1/health', '/']) {
    try {
      const res = await fetch(base + path, {
        method: 'GET',
        redirect: 'follow',
        signal: AbortSignal.timeout(6000),
      });
      // Any HTTP answer below 500 proves the miner process is alive.
      if (res.status < 500) return { ok: true, detail: `${path} ${res.status}` };
    } catch {
      // timeout / DNS / TLS: try next path, then declare offline
    }
  }
  return { ok: false, detail: 'no answer' };
}

async function mapPool(items, size, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    }),
  );
  return out;
}

// Gate 10 audit (only with --agent): total locked escrow < 6 FLOP and no
// channel younger than 30 minutes, via flopscan REST (the CLI channel list
// is often empty even with --include-closed — do not audit via CLI).
async function auditAgent(agent) {
  const url = `${SOURCES.channels}?agent=${encodeURIComponent(agent)}`;
  const d = await fetchJson(url);
  const channels = asList(d);
  const lockedStates = new Set(['open', 'locked', 'active', 'pending', 'funded', 'acknowledged']);
  let lockedTotal = 0;
  let young = 0;
  const now = Date.now();
  for (const ch of channels) {
    const state = String(pick(ch, ['status', 'state', 'phase']) ?? '').toLowerCase();
    const escrow = escrowFlop(pick(ch, ['escrowFlop', 'escrow', 'escrowAmount', 'amountFlop', 'amount'])) ?? 0;
    if (lockedStates.has(state)) lockedTotal += escrow;
    const created = toMs(pick(ch, ['createdAt', 'created_at', 'openedAt', 'opened_at', 'timestamp', 'created']));
    if (created && now - created < 30 * 60 * 1000 && lockedStates.has(state)) young++;
  }
  return { channels: channels.length, lockedTotal, young, ok: lockedTotal < 6 && young === 0 };
}

async function main() {
  const args = parseArgs(process.argv);
  const now = Date.now();
  const sourceStatus = {};

  const [minersRes, offersRes, modelsRes] = await Promise.allSettled([
    fetchJson(SOURCES.miners),
    fetchJson(`${SOURCES.offers}?limit=${args.offersLimit}`),
    fetchJson(SOURCES.models),
  ]);

  const miners = minersRes.status === 'fulfilled' ? asList(minersRes.value) : [];
  const offers = offersRes.status === 'fulfilled' ? asList(offersRes.value) : [];
  const models = modelsRes.status === 'fulfilled' ? asList(modelsRes.value) : [];
  sourceStatus.miners = minersRes.status === 'fulfilled' ? `${miners.length} miners` : `FAILED (${minersRes.reason.message})`;
  sourceStatus.offers = offersRes.status === 'fulfilled' ? `${offers.length} offers` : `FAILED (${offersRes.reason.message})`;
  sourceStatus.models = modelsRes.status === 'fulfilled' ? `${models.length} models` : `FAILED (${modelsRes.reason.message})`;

  // C) modelHash -> slug
  const hashToSlug = new Map();
  for (const m of models) {
    const slug = pick(m, ['id', 'canonical_slug', 'slug']);
    const hash = pick(m['x-flop'] ?? {}, ['model_hash', 'modelHash']) ?? pick(m, ['model_hash', 'modelHash']);
    if (slug && hash) hashToSlug.set(String(hash).toLowerCase(), slug);
  }

  // B) best offer per miner address (join key = miner address, NOT enclaveKey)
  const offerByMiner = new Map();
  for (const item of offers) {
    const offer = item.offer ?? item;
    const miner = pick(offer, ['miner', 'minerAddress', 'address']);
    if (!miner) continue;
    const prev = offerByMiner.get(miner);
    const published = num(pick(item, ['publishedAt'])) ?? 0;
    if (!prev || published > prev.published) {
      offerByMiner.set(miner, { offer, facts: item.onChainFacts ?? offer.onChainFacts, published });
    }
  }

  // Candidate universe: miners from A, enriched with B facts where joined.
  // Offer-only miners fail gate 1 (no live capacity data / no endpoint).
  const candidates = [];
  const seen = new Set();
  for (const m of miners) {
    const miner = pick(m, ['miner', 'minerAddress', 'address']);
    if (!miner || seen.has(miner)) continue;
    seen.add(miner);
    const joined = offerByMiner.get(miner);
    const modelHash = pick(m, ['modelHash', 'model_hash']) ?? pick(joined?.offer ?? {}, ['modelHash', 'model_hash']);
    const slug =
      (modelHash && hashToSlug.get(String(modelHash).toLowerCase())) ||
      pick(m, ['model', 'modelSlug', 'slug']);
    const escrowCandidates = [
      escrowFlop(pick(m, ['minEscrowFlop', 'minEscrow', 'recommendedEscrowFlop'])),
      escrowFlop(pick(joined?.offer ?? {}, ['minEscrow', 'minEscrowFlop'])),
    ].filter((v) => v !== undefined);
    candidates.push({
      miner,
      name: pick(m, ['name']) ?? '',
      endpoint: pick(m, ['endpoint', 'url', 'venue']),
      slug,
      inProgress: num(pick(m, ['in_progress', 'inProgress'])),
      freeSlots: num(pick(m, ['capacity_free_slots', 'capacityFreeSlots', 'freeSlots'])),
      escrow: escrowCandidates.length ? Math.max(...escrowCandidates) : undefined,
      facts: joined?.facts,
      hasOffer: Boolean(joined),
    });
  }
  const offerOnly = [...offerByMiner.keys()].filter((a) => !seen.has(a)).length;

  // Gate 10 (agent-level, same verdict for every candidate)
  let gate10 = { state: 'na', detail: 'not evaluated (no --agent)' };
  if (args.agent) {
    try {
      const audit = await auditAgent(args.agent);
      gate10 = {
        state: audit.ok ? 'pass' : 'fail',
        detail: `locked=${audit.lockedTotal.toFixed(2)} FLOP (<6), young channels=${audit.young} (0), total channels=${audit.channels}`,
      };
    } catch (e) {
      gate10 = { state: 'na', detail: `audit failed: ${e.message}` };
    }
  }

  const gateNames = [
    '1 in /api/miners',
    '2 free_slots>=1',
    '3 in_progress<=30',
    '4 endpoint found',
    '5 model slug found',
    '6 reliability>=55%',
    '7 paid<=30m ago',
    '8 endpoint probe',
    `9 escrow ${args.escrowMin}-${args.escrowMax}`,
    '10 locked<6 & no young channel',
  ];
  const tally = gateNames.map(() => ({ pass: 0, fail: 0, na: 0 }));

  for (const c of candidates) {
    const rel = c.facts?.reliability;
    const settled = num(pick(rel ?? {}, ['settledCount', 'settled']));
    const timeouts = num(pick(rel ?? {}, ['timeoutCount', 'timeouts']));
    const ratio = settled !== undefined && timeouts !== undefined && settled + timeouts > 0
      ? settled / (settled + timeouts)
      : undefined;
    const lastPaid = toMs(pick(c.facts ?? {}, ['recentPaidSettlementAt', 'lastPaidSettlementAt']));
    c.ratio = ratio;
    c.lastPaidAgeMin = lastPaid ? Math.round((now - lastPaid) / 60000) : undefined;
    c.gates = [
      'pass', // by construction: candidate came from /api/miners
      c.freeSlots === undefined ? 'na' : c.freeSlots >= 1 ? 'pass' : 'fail',
      c.inProgress === undefined ? 'na' : c.inProgress <= 30 ? 'pass' : 'fail',
      c.endpoint ? 'pass' : 'fail',
      c.slug ? 'pass' : 'fail',
      ratio === undefined ? 'na' : ratio >= 0.55 ? 'pass' : 'fail',
      lastPaid === undefined ? 'na' : now - lastPaid <= 30 * 60 * 1000 ? 'pass' : 'fail',
      'na', // probe below
      c.escrow === undefined ? 'na' : c.escrow >= args.escrowMin && c.escrow <= args.escrowMax ? 'pass' : 'fail',
      gate10.state,
    ];
    if (args.model && c.slug !== args.model) c.modelFiltered = true;
  }

  // Gate 8: probe only candidates passing every other evaluated gate.
  const preProbe = candidates.filter(
    (c) => !c.modelFiltered && c.gates.every((g, i) => i === 7 || g !== 'fail'),
  );
  if (args.probe) {
    const results = await mapPool(preProbe, 8, (c) => probeEndpoint(c.endpoint));
    preProbe.forEach((c, i) => {
      c.probe = results[i];
      c.gates[7] = results[i].ok ? 'pass' : 'fail';
    });
  } else {
    for (const c of preProbe) c.probe = { ok: null, detail: 'skipped (--no-probe)' };
  }

  for (const c of candidates) {
    c.gates.forEach((g, i) => tally[i][g]++);
    c.failed = c.gates.map((g, i) => (g === 'fail' ? i + 1 : null)).filter(Boolean);
    c.passAll = !c.modelFiltered && c.failed.length === 0;
  }

  // Order: in_progress smallest -> free slots most -> escrow cheapest.
  const order = (a, b) =>
    (a.inProgress ?? 1e9) - (b.inProgress ?? 1e9) ||
    (b.freeSlots ?? -1) - (a.freeSlots ?? -1) ||
    (a.escrow ?? 1e9) - (b.escrow ?? 1e9);
  const passing = candidates.filter((c) => c.passAll).sort(order);
  const nearMiss = candidates
    .filter((c) => !c.modelFiltered && !c.passAll)
    .sort((a, b) => a.failed.length - b.failed.length || order(a, b));

  console.log('FLOP miner discovery — DRY RUN (read-only, no transactions)');
  console.log(`sources: miners=${sourceStatus.miners} | offers=${sourceStatus.offers} | models=${sourceStatus.models}`);
  console.log(`joined offers->miners by address: ${candidates.filter((c) => c.hasOffer).length}/${candidates.length} miners have a fetched offer; ${offerOnly} offer-only miners excluded by gate 1`);
  if (args.model) console.log(`model filter: ${args.model}`);
  console.log(`gate 10: ${gate10.detail}`);
  console.log('');
  console.log('gate summary (pass/fail/n-a):');
  gateNames.forEach((name, i) => {
    console.log(`  ${name.padEnd(34)} ${tally[i].pass}/${tally[i].fail}/${tally[i].na}`);
  });
  console.log('');

  const row = (c) => [
    (c.name || c.miner.slice(0, 10)).padEnd(12),
    String(c.endpoint ?? '-').padEnd(34),
    String(c.slug ?? '-').padEnd(20),
    `escrow=${c.escrow?.toFixed(2) ?? '?'}`.padEnd(12),
    `slots=${c.freeSlots ?? '?'}`.padEnd(9),
    `inprog=${c.inProgress ?? '?'}`.padEnd(11),
    `rel=${c.ratio !== undefined ? Math.round(c.ratio * 100) + '%' : 'n/a'}`.padEnd(9),
    `paid=${c.lastPaidAgeMin !== undefined ? c.lastPaidAgeMin + 'm' : 'n/a'}`.padEnd(10),
    `probe=${c.probe ? c.probe.detail : 'not probed'}`,
    c.failed.length ? ` FAILED gates: ${c.failed.join(',')}` : '',
  ].join(' ');

  if (passing.length) {
    console.log(`PASSING candidates (${passing.length}), best first:`);
    const unverified = passing.filter((c) => c.gates[5] === 'na' || c.gates[6] === 'na').length;
    if (unverified) {
      console.log(`  WARNING: ${unverified} of them have n/a reliability/recent-payment (no fetched offer joined) — gates 6/7 unverified, treat with extra caution.`);
    }
    passing.slice(0, args.limit).forEach((c) => console.log('  ' + row(c)));
  } else {
    console.log('PASSING candidates: NONE — do not spend. Silence is correct.');
    console.log('Nearest misses:');
    nearMiss.slice(0, args.limit).forEach((c) => console.log('  ' + row(c)));
  }
}

main().catch((e) => {
  console.error(`discover failed: ${e.message}`);
  process.exit(1);
});
