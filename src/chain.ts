import {
  Contract,
  JsonRpcProvider,
  Wallet,
  getAddress,
} from "ethers";
import { CHAIN_ID, RPC_HTTP } from "./config.js";

export const provider = new JsonRpcProvider(RPC_HTTP, {
  name: "Robinhood Chain",
  chainId: CHAIN_ID,
});

export function walletFromKey(privateKey: string) {
  return new Wallet(privateKey, provider);
}

export const NFT_ABI = [
  "function balanceOf(address owner) view returns(uint256)",
  "function totalSupply() view returns(uint256)",
  "function maxSupply() view returns(uint256)",
];

export const SEADROP_ABI = [
  "function mintPublic(address nftContract,address feeRecipient,address minterIfNotPayer,uint256 quantity) payable",
  "function getPublicDrop(address nftContract) view returns(tuple(uint80 mintPrice,uint48 startTime,uint48 endTime,uint16 maxTotalMintableByWallet,uint16 feeBps,bool restrictFeeRecipients))",
  "function getAllowedFeeRecipients(address nftContract) view returns(address[])",
];

export function nftContract(a: string) {
  return new Contract(getAddress(a), NFT_ABI, provider);
}

export function seaDropContract(a: string) {
  return new Contract(getAddress(a), SEADROP_ABI, provider);
}

export function sleep(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}

export function utcIst(d: Date) {
  return {
    utc:
      d.toISOString().replace(".000Z", " UTC").replace("T", " "),
    ist:
      d.toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        hour12: false,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }) + " IST",
  };
}
