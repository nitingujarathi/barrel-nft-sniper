# Barrel Nft Sniper — Multi-Wallet FAST


**one manually approved collection → first N configured wallets → same collection**

## Configure wallets

In `.env`:

```env
PRIVATE_KEYS=0xKEY1,0xKEY2,0xKEY3,0xKEY4,0xKEY5
```

The order matters. `--wallets N` uses wallets 1 through N.

Never commit `.env` or expose real private keys.

## Commands

Approve a collection:

```powershell
npm run approve -- 0xNFT_CONTRACT
```

Select 2 wallets and 3 NFTs per wallet:

```powershell
npm start -- --collection deadbearshood --quantity 3 --wallets 2
```

That means:

- Wallet 1 → same collection → 3 NFTs
- Wallet 2 → same collection → 3 NFTs
- total requested = 6

Use 5 wallets:

```powershell
npm start -- --collection deadbearshood --quantity 2 --wallets 5
```

Use all 10 if 10 keys are configured:

```powershell
npm start -- --collection deadbearshood --quantity 1 --wallets 10
```

## Dry run

```powershell
npm run dry -- --collection deadbearshood --quantity 2 --wallets 5
```

Dry mode simulates the selected wallets and **does not broadcast**.

## Multiple terminals

Each terminal can target a different manually approved collection:

```powershell
npm start -- --collection collection-a --quantity 1 --wallets 5
```

and another terminal:

```powershell
npm start -- --collection collection-b --quantity 2 --wallets 3
```

Both use the same configured wallet list, but each process selects its own first N wallets.

## Important

V2.8 executes the supported SeaDrop public-mint path. It does not guess arbitrary non-SeaDrop mint mechanisms.

`--quantity` is **per wallet**, not total.

`--wallets 5 --quantity 3` means up to 15 NFTs total.

V2.8 prepares/simulates all selected wallets before broadcast, then broadcasts their transactions concurrently. Each wallet has its own nonce and balance.

Do not use the same wallet in two simultaneous processes targeting the same collection unless you intentionally want competing transactions/nonces.
