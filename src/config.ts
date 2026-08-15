import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { getAddress, isAddress } from "ethers";

export const CHAIN_ID = 4663;
export const RPC_HTTP = process.env.RPC_HTTP || "https://rpc.mainnet.chain.robinhood.com";

const argv = process.argv.slice(2);
function cliValue(name: string) {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : undefined;
}

export const COLLECTION_ID =
  cliValue("--collection") || process.env.COLLECTION_ID || "";

export const QUANTITY = Math.max(
  1,
  Number(cliValue("--quantity") || process.env.QUANTITY || "1")
);

export const WALLET_COUNT = Math.max(
  1,
  Number(cliValue("--wallets") || process.env.WALLETS || "1")
);

export const PRIVATE_KEYS = (process.env.PRIVATE_KEYS || "")
  .split(",")
  .map((x) => x.trim())
  .filter(Boolean);

export const GAS_LIMIT = BigInt(process.env.GAS_LIMIT || "220000");
export const GAS_MULTIPLIER = Number(process.env.GAS_MULTIPLIER || "1.10");

export const OPEN_POLL_MS = Math.max(
  100,
  Number(process.env.OPEN_POLL_MS || "250")
);
export const RETRY_POLL_MS = Math.max(
  100,
  Number(process.env.RETRY_POLL_MS || "200")
);
export const SIMULATION_RETRY_MS = Math.max(
  100,
  Number(process.env.SIMULATION_RETRY_MS || "150")
);
export const SIMULATION_RETRY_TIMEOUT_MS = Math.max(
  1000,
  Number(process.env.SIMULATION_RETRY_TIMEOUT_MS || "30000")
);

export const VERIFY_MINT =
  (process.env.VERIFY_MINT || "true").toLowerCase() === "true";
export const VERIFY_TIMEOUT_MS = Math.max(
  1000,
  Number(process.env.VERIFY_TIMEOUT_MS || "15000")
);
export const RETRY_REMAINING =
  (process.env.RETRY_REMAINING || "true").toLowerCase() === "true";
export const MAX_RETRIES = Math.max(
  0,
  Number(process.env.MAX_RETRIES || "2")
);

export type Collection = {
  name: string;
  nft: string;
  enabled: boolean;
  mintMethod?: string;
  seaDrop?: string;
  feeRecipient?: string;
  mintPriceWei?: string;
  publicStart?: string | null;
  publicEnd?: string | null;
};

function addr(v: string, label: string) {
  if (!isAddress(v)) throw new Error(`${label}: invalid address`);
  return getAddress(v);
}

export function loadCollections(): Record<string, Collection> {
  const file = path.resolve("collections/approved.json");
  const db = JSON.parse(fs.readFileSync(file, "utf8")) as Record<
    string,
    Collection
  >;

  for (const [id, c] of Object.entries(db)) {
    c.nft = addr(c.nft, `${id}.nft`);
    if (c.seaDrop) c.seaDrop = addr(c.seaDrop, `${id}.seaDrop`);
    if (c.feeRecipient)
      c.feeRecipient = addr(c.feeRecipient, `${id}.feeRecipient`);
  }

  return db;
}

export function saveCollections(db: Record<string, Collection>) {
  fs.writeFileSync(
    path.resolve("collections/approved.json"),
    JSON.stringify(db, null, 2) + "\n"
  );
}

export function selectedCollection() {
  if (!COLLECTION_ID)
    throw new Error(
      "COLLECTION_ID missing in .env (or use --collection <id>)"
    );

  const c = loadCollections()[COLLECTION_ID];
  if (!c) throw new Error(`Unknown COLLECTION_ID "${COLLECTION_ID}"`);
  if (!c.enabled)
    throw new Error(`Collection "${COLLECTION_ID}" is disabled`);

  return c;
}

export function selectedKeys() {
  if (!PRIVATE_KEYS.length) {
    throw new Error(
      "PRIVATE_KEYS missing in .env. Use comma-separated private keys."
    );
  }

  if (!Number.isInteger(WALLET_COUNT) || WALLET_COUNT < 1) {
    throw new Error("--wallets must be a positive integer");
  }

  if (WALLET_COUNT > PRIVATE_KEYS.length) {
    throw new Error(
      `Requested ${WALLET_COUNT} wallets, but only ${PRIVATE_KEYS.length} PRIVATE_KEYS are configured.`
    );
  }

  return PRIVATE_KEYS.slice(0, WALLET_COUNT);
}
