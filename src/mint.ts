import { Interface, getAddress } from "ethers";
import {
  COLLECTION_ID,
  QUANTITY,
  WALLET_COUNT,
  GAS_LIMIT,
  GAS_MULTIPLIER,
  OPEN_POLL_MS,
  VERIFY_MINT,
  VERIFY_TIMEOUT_MS,
  RETRY_REMAINING,
  MAX_RETRIES,
  selectedCollection,
  selectedKeys,
} from "./config.js";
import {
  provider,
  walletFromKey,
  nftContract,
  seaDropContract,
  sleep,
  utcIst,
} from "./chain.js";

const iface = new Interface([
  "function mintPublic(address,address,address,uint256)",
]);
const transferIface = new Interface([
  "event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)",
]);
const ZERO = "0x0000000000000000000000000000000000000000";
const DEFAULT_FEE =
  "0x0000a26b00c1F0DF003000390027140000fAa719";

type Stage = {
  start: Date;
  end: Date;
  price: bigint;
  maxPerWallet: number;
};

async function stage(c: any): Promise<Stage> {
  if (!c.seaDrop) throw new Error("SeaDrop missing for this collection.");

  const d = await seaDropContract(c.seaDrop).getPublicDrop(c.nft);

  return {
    start: new Date(Number(d.startTime) * 1000),
    end: new Date(Number(d.endTime) * 1000),
    price: BigInt(d.mintPrice),
    maxPerWallet: Number(d.maxTotalMintableByWallet),
  };
}

async function feeRecipient(c: any): Promise<string> {
  if (c.feeRecipient) return getAddress(c.feeRecipient);
  if (!c.seaDrop) throw new Error("SeaDrop missing for this collection.");

  const list = await seaDropContract(c.seaDrop).getAllowedFeeRecipients(c.nft);
  if (list?.length) return getAddress(list[0]);

  return getAddress(DEFAULT_FEE);
}

function showStage(s: Stage) {
  const a = utcIst(s.start);
  const b = utcIst(s.end);

  console.log(`public start UTC...... ${a.utc}`);
  console.log(`public start IST...... ${a.ist}`);
  console.log(`public end UTC........ ${b.utc}`);
  console.log(`public end IST........ ${b.ist}`);
  console.log(`price................. ${s.price} wei`);

  if (s.maxPerWallet)
    console.log(`max/wallet............ ${s.maxPerWallet}`);
}

function countdown(ms: number) {
  const x = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(x / 3600);
  const m = Math.floor((x % 3600) / 60);
  const sec = x % 60;

  return `${String(h).padStart(2, "0")}h ${String(m).padStart(
    2,
    "0"
  )}m ${String(sec).padStart(2, "0")}s`;
}

async function waitUntilOpen(c: any): Promise<Stage> {
  console.log(`\nmonitoring........... ${COLLECTION_ID} continuously`);

  while (true) {
    const fresh = await stage(c);
    const now = Date.now();

    if (now >= fresh.end.getTime())
      throw new Error("Public mint has already ended.");

    if (now >= fresh.start.getTime()) {
      console.log("\nPUBLIC MINT OPEN");
      return fresh;
    }

    const left = fresh.start.getTime() - now;
    process.stdout.write(
      `\rstatus................ WAITING | starts in ${countdown(left)}   `
    );

    await sleep(Math.min(OPEN_POLL_MS, Math.max(100, left)));
  }
}

function buildTx(c: any, q: number, price: bigint, recipient: string) {
  const data = iface.encodeFunctionData("mintPublic", [
    c.nft,
    recipient,
    ZERO,
    q,
  ]);

  const gas =
    (GAS_LIMIT * BigInt(Math.ceil(GAS_MULTIPLIER * 100))) / 100n;

  return {
    to: c.seaDrop,
    data,
    value: price * BigInt(q),
    gasLimit: gas,
  };
}

function errorText(e: any) {
  return e instanceof Error ? e.message : String(e);
}

function countMintedFromReceipt(
  receipt: any,
  payer: string
): number {
  const target = payer.toLowerCase();
  let count = 0;

  for (const log of receipt?.logs ?? []) {
    try {
      const parsed = transferIface.parseLog(log);
      if (
        parsed &&
        String(parsed.args.from).toLowerCase() === ZERO.toLowerCase() &&
        String(parsed.args.to).toLowerCase() === target
      ) {
        count++;
      }
    } catch {
      // Ignore logs that are not ERC-721 Transfer events.
    }
  }

  return count;
}

async function verifyBalanceAfter(
  nft: string,
  payer: string,
  expected: number
) {
  if (!VERIFY_MINT) return expected;

  const contract = nftContract(nft);
  const deadline = Date.now() + VERIFY_TIMEOUT_MS;
  let last = 0;

  while (Date.now() < deadline) {
    try {
      last = Number(await contract.balanceOf(payer));
      if (last >= expected) return expected;
    } catch {
      // Continue until timeout.
    }
    await sleep(500);
  }

  return last;
}

async function sendOnce(
  c: any,
  q: number,
  key: string,
  index: number,
  price: bigint,
  recipient: string
) {
  const w = walletFromKey(key);
  const payer = await w.getAddress();

  // No pre-send simulation and no pre-send balance check.
  // Only the minimum current transaction data needed for broadcast is fetched.
  const tx = buildTx(c, q, price, recipient);

  const [fee, nonce] = await Promise.all([
    provider.getFeeData(),
    provider.getTransactionCount(payer, "pending"),
  ]);

  const gp = (fee.gasPrice ?? 0n) * 105n / 100n;

  const sent = await w.sendTransaction({
    ...tx,
    nonce,
    gasPrice: gp,
  });

  console.log(`WALLET ${index} TX SENT: ${sent.hash}`);

  const rc = await sent.wait();

  if (!rc || rc.status !== 1)
    throw new Error(
      `Wallet ${index} transaction failed: ${sent.hash}`
    );

  console.log(
    `WALLET ${index} CONFIRMED | block ${rc.blockNumber} | gas ${rc.gasUsed}`
  );

  let minted = countMintedFromReceipt(rc, payer);

  if (minted < q && VERIFY_MINT) {
    // Receipt parsing is the first verification method; the balance
    // fallback happens only after confirmation and therefore is not on
    // the latency-critical path.
    const current = await verifyBalanceAfter(c.nft, payer, q);
    if (current >= q) minted = q;
  }

  return {
    index,
    payer,
    minted,
    requested: q,
    txHash: sent.hash,
  };
}

async function sendWithRetry(
  c: any,
  q: number,
  key: string,
  index: number,
  price: bigint,
  recipient: string
) {
  let remaining = q;
  let attempts = 0;
  let last: any = null;

  while (remaining > 0) {
    attempts++;

    try {
      const result = await sendOnce(
        c,
        remaining,
        key,
        index,
        price,
        recipient
      );

      if (!VERIFY_MINT || result.minted >= remaining) {
        return {
          ...result,
          minted: q,
          requested: q,
          attempts,
        };
      }

      const mintedNow = Math.max(0, result.minted);
      remaining -= mintedNow;

      if (remaining <= 0) {
        return { ...result, minted: q, requested: q, attempts };
      }

      last = new Error(
        `Wallet ${index} confirmed ${mintedNow}/${remaining + mintedNow}; ${remaining} remaining.`
      );
    } catch (e) {
      last = e;
    }

    if (!RETRY_REMAINING || attempts > MAX_RETRIES || remaining <= 0) {
      throw last instanceof Error
        ? last
        : new Error(errorText(last));
    }
  }

  throw last instanceof Error ? last : new Error("Mint failed.");
}

async function run(dry: boolean) {
  const c = selectedCollection();
  const keys = selectedKeys();

  if (c.mintMethod !== "seadrop") {
    throw new Error(
      `Unsupported mint method "${c.mintMethod}" in V2.8.`
    );
  }

  if (WALLET_COUNT > keys.length) {
    throw new Error(
      `Requested ${WALLET_COUNT} wallets but only ${keys.length} are configured.`
    );
  }

  const wallets = keys.map((key) => walletFromKey(key));

  console.log(
    `\n── ${dry ? "DRY" : "MINT"} ───────────────────────────────`
  );
  console.log(`collection............ ${COLLECTION_ID}`);
  console.log(`name.................. ${c.name}`);
  console.log(`nft................... ${c.nft}`);
  console.log("mechanism............. seadrop-public");
  console.log(`wallets selected...... ${WALLET_COUNT}`);
  console.log(`quantity / wallet..... ${QUANTITY}`);
  console.log(`total requested....... ${WALLET_COUNT * QUANTITY}`);

  for (let i = 0; i < wallets.length; i++) {
    const a = await wallets[i].getAddress();
    console.log(
      `wallet ${i + 1}................. ${a.slice(0, 6)}...${a.slice(-4)}`
    );
  }

  // Discovery is performed before the hot path.
  let initial = await stage(c);
  showStage(initial);

  // Cache collection-specific data that does not need to be queried
  // at the exact opening moment.
  const recipient = await feeRecipient(c);

  if (dry) {
    if (Date.now() < initial.start.getTime()) {
      console.log(
        `\nWAITING FOR PUBLIC MINT`
      );
      console.log(
        `public start UTC...... ${utcIst(initial.start).utc}`
      );
      console.log(
        `public start IST...... ${utcIst(initial.start).ist}`
      );
      console.log("DRY_RUN=true — NOTHING BROADCAST.");
      console.log(
        `would send........... ${WALLET_COUNT} transaction(s)`
      );
      console.log(
        `would mint............ ${WALLET_COUNT * QUANTITY} NFT(s) total`
      );
      return;
    }

    console.log("\nPUBLIC MINT OPEN");
    console.log("DRY_RUN=true — NOTHING BROADCAST.");
    console.log(
      `would send........... ${WALLET_COUNT} transaction(s)`
    );
    console.log(
      `would mint............ ${WALLET_COUNT * QUANTITY} NFT(s) total`
    );
    return;
  }

  // Continuously monitor the live public-drop state. At the instant the
  // state is open, do not simulate or re-run preparation.
  const live = await waitUntilOpen(c);

  if (Date.now() >= live.end.getTime()) {
    throw new Error("Public mint ended.");
  }

  // The live stage query above supplies the current price. The calldata
  // itself is built locally; no eth_call simulation is performed.
  const price = live.price;

  const results = await Promise.allSettled(
    keys.map((key, i) =>
      sendWithRetry(
        c,
        QUANTITY,
        key,
        i + 1,
        price,
        recipient
      )
    )
  );

  let ok = 0;
  let failed = 0;

  console.log(
    "\n── MINT RESULTS ─────────────────────────────────"
  );

  for (const r of results) {
    if (r.status === "fulfilled") {
      ok++;
      console.log(
        `wallet ${r.value.index}............... ${r.value.minted}/${r.value.requested} confirmed | ${r.value.txHash}`
      );
    } else {
      failed++;
      console.log(
        `wallet failed............. ${errorText(r.reason)}`
      );
    }
  }

  console.log(`wallets successful....... ${ok}/${results.length}`);
  console.log(`wallets failed........... ${failed}/${results.length}`);

  if (failed > 0) {
    throw new Error(
      `${failed} wallet transaction(s) failed. Check the individual wallet results above.`
    );
  }
}

export async function check() {
  await run(true);
}

export async function execute(o?: { dryRun?: boolean }) {
  await run(o?.dryRun === true);
}
