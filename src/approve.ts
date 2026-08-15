import {Contract,JsonRpcProvider,getAddress,isAddress} from "ethers";
import readline from "node:readline/promises";
import {stdin as input,stdout as output} from "node:process";
import {CHAIN_ID,RPC_HTTP,loadCollections,saveCollections,Collection,PRIVATE_KEYS} from "./config.js";

const NFT=["function name() view returns(string)"];
const SD=[
  "function getPublicDrop(address) view returns(tuple(uint80 mintPrice,uint48 startTime,uint48 endTime,uint16 maxTotalMintableByWallet,uint16 feeBps,bool restrictFeeRecipients))",
  "function getAllowedFeeRecipients(address) view returns(address[])"
];
const SEA="0x00005EA00Ac477B1030CE78506496e8C2dE24bf5";
const OPENSEA_FEE="0x0000a26b00c1F0DF003000390027140000fAa719";

function slug(n:string,a:string){return n.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||a.slice(2,10).toLowerCase()}

export async function approveCommand(raw:string){
 if(!raw||!isAddress(raw))throw new Error("Usage: npm run approve -- 0xNFT_CONTRACT");
 const nft=getAddress(raw),p=new JsonRpcProvider(RPC_HTTP,{name:"Robinhood Chain",chainId:CHAIN_ID});
 const nc=new Contract(nft,NFT,p);let name="Unknown collection";try{name=await nc.name()}catch{}
 let seaDrop:string|undefined,feeRecipient:string|undefined,mintPriceWei:string|undefined,start:string|undefined,end:string|undefined,restricted=false;

 try{
  const sd=new Contract(SEA,SD,p);
  const d=await sd.getPublicDrop(nft);
  const nonzero=BigInt(d.startTime)!==0n || BigInt(d.endTime)!==0n || BigInt(d.mintPrice)!==0n || Number(d.maxTotalMintableByWallet)!==0 || Number(d.feeBps)!==0;
  // A zero/default public-drop struct is not enough to classify a collection.
  // Require either a configured stage or a known allowed fee recipient.
  let allowed:string[]=[];
  try{allowed=(await sd.getAllowedFeeRecipients(nft)).map((x:string)=>getAddress(x))}catch{}
  if(nonzero || allowed.length){
    seaDrop=SEA;
    mintPriceWei=BigInt(d.mintPrice).toString();
    start=new Date(Number(d.startTime)*1000).toISOString();
    end=new Date(Number(d.endTime)*1000).toISOString();
    restricted=Boolean(d.restrictFeeRecipients);
    if(allowed.length)feeRecipient=allowed[0];
    else if(!restricted)feeRecipient=getAddress(OPENSEA_FEE);
  }
 }catch(e){
  // Do not turn an ABI/lookup problem into a false "manual" classification.
  console.log(`SeaDrop probe........ ERROR (${e instanceof Error?e.message:"unknown"})`);
 }

 console.log("\n── COLLECTION APPROVAL / DISCOVERY ─────────────────────");
 console.log(`chain................. Robinhood Chain (${CHAIN_ID})`);
 console.log(`name.................. ${name}`);
 console.log(`nft................... ${nft}`);
 console.log(`wallets configured..... ${PRIVATE_KEYS.length}`);
 console.log(`SeaDrop public........ ${seaDrop?"YES":"NO"}`);
 if(seaDrop){
   console.log(`SeaDrop............... ${seaDrop}`);
   console.log(`public price.......... ${mintPriceWei} wei`);
   console.log(`public start UTC...... ${start}`);
   console.log(`public end UTC........ ${end}`);
   console.log(`fee recipients........ ${feeRecipient||"not discovered"}`);
   console.log(`fee restriction....... ${restricted}`);
 }

 const rl=readline.createInterface({input,output});
 try{
  const ans=(await rl.question("\nApprove this collection? [y/N] ")).trim().toLowerCase();
  if(ans!=="y"&&ans!=="yes"){console.log("Not approved.");return}
  const id=slug(name,nft),db=loadCollections();
  const c:Collection={
    name,nft,enabled:true,mintMethod:seaDrop?"seadrop":"manual",
    ...(seaDrop?{seaDrop}:{}),
    ...(feeRecipient?{feeRecipient}:{}),
    ...(mintPriceWei!==undefined?{mintPriceWei}:{}),
    ...(start?{publicStart:start}:{}),
    ...(end?{publicEnd:end}:{})
  };
  db[id]=c;saveCollections(db);
  console.log("\n✓ APPROVED");
  console.log(`collection id......... ${id}`);
  console.log("saved................. collections/approved.json");
  console.log(`set .env: COLLECTION_ID=${id}`);
 }finally{rl.close()}
}
