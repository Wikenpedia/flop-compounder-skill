#!/usr/bin/env node
// preflight-finality.mjs — sample FLOP testnet finality lag before spending.
//
// Lag = best block - finalized block, read over the public testnet RPC.
// Rule of thumb from field use (13 Dec 2026):
//   - lag stuck in the hundreds  -> WAIT, do not open a channel
//   - lag < 50 and finalized moving between samples -> OK to spend
//     (the upstream tool also waits for finality and stops safely if stalled)
//
// Usage:
//   node scripts/preflight-finality.mjs [--samples 3] [--interval 30] [--rpc wss://testnet.flop.network]
//
// Exit code 0 = OK to spend, 2 = wait, 1 = error. Read-only: no keystore needed.

import { ApiPromise, WsProvider } from "@polkadot/api";

function parseArgs(argv) {
  const opts = { samples: 3, interval: 30, rpc: "wss://testnet.flop.network" };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--samples") opts.samples = Number(argv[++i]);
    else if (a === "--interval") opts.interval = Number(argv[++i]);
    else if (a === "--rpc") opts.rpc = String(argv[++i]);
    else if (a === "--help" || a === "-h") {
      console.log("Usage: node preflight-finality.mjs [--samples N] [--interval SECONDS] [--rpc URL]");
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${a}`);
      process.exit(1);
    }
  }
  if (!Number.isInteger(opts.samples) || opts.samples < 1) {
    console.error("--samples must be a positive integer");
    process.exit(1);
  }
  if (!Number.isFinite(opts.interval) || opts.interval < 0) {
    console.error("--interval must be a non-negative number of seconds");
    process.exit(1);
  }
  return opts;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const opts = parseArgs(process.argv);
  const provider = new WsProvider(opts.rpc);
  const api = await ApiPromise.create({ provider, throwOnConnect: true });

  const readings = [];
  try {
    for (let i = 0; i < opts.samples; i++) {
      if (i > 0) await sleep(opts.interval * 1000);
      const [best, finalizedHash] = await Promise.all([
        api.rpc.chain.getHeader(),
        api.rpc.chain.getFinalizedHead(),
      ]);
      const finalized = await api.rpc.chain.getHeader(finalizedHash);
      const bestNum = best.number.toNumber();
      const finNum = finalized.number.toNumber();
      const lag = bestNum - finNum;
      readings.push({ best: bestNum, finalized: finNum, lag });
      console.log(
        `sample ${i + 1}/${opts.samples}: best=${bestNum} finalized=${finNum} lag=${lag}`
      );
    }
  } finally {
    await api.disconnect().catch(() => {});
  }

  const last = readings[readings.length - 1];
  const finalizedMoved =
    readings.length < 2 || last.finalized > readings[0].finalized;
  const maxLag = Math.max(...readings.map((r) => r.lag));

  if (last.lag < 50 && finalizedMoved) {
    console.log(
      `OK: lag ${last.lag} (<50) and finalized is moving. Safe to spend; ` +
        `the tool will still wait for finality itself.`
    );
    process.exit(0);
  }
  console.log(
    `WAIT: lag ${last.lag} (max ${maxLag}), finalized ${finalizedMoved ? "moving" : "NOT moving"}. ` +
      `Do not open a channel yet; re-check in a few minutes.`
  );
  process.exit(2);
}

main().catch((err) => {
  console.error(`preflight error: ${err?.message ?? err}`);
  process.exit(1);
});
