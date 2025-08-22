# Solana NFT Mint Discord Bot (LMNFT/Helius)

A minimal Discord bot that posts in your channel **every time an NFT in your collection is minted** on Solana. It shows the image and the NFT number if present in metadata (e.g., `My Collection #123`). It uses **Helius Webhooks** for accurate, real-time detection and the **DAS getAsset** API to pull image + name reliably.

## Prereqs
- A Discord server where you can add bots
- Node.js 18+
- A Helius account + API key (free tier works)
- The **Verified Collection Address** for your LMNFT collection

## 1) Create the Discord bot
1. Discord Developer Portal → New Application.
2. Under **Bot**, add a bot. Copy the **Token** → `DISCORD_BOT_TOKEN`.
3. Under **OAuth2 → URL Generator**: scopes `bot` → Bot Permissions: **Send Messages**, **Embed Links**, **Attach Files**.
4. Invite the bot to your server.
5. Right‑click your target channel → **Copy Channel ID** → `DISCORD_CHANNEL_ID`.

## 2) Get your Helius API key
Create a project at Helius dashboard and copy the API key → `HELIUS_API_KEY`.

## 3) Find your Verified Collection Address
On your LMNFT collection page / marketplaces, look for the **Collection** mint address (44‑char base58). Set it as `VERIFIED_COLLECTION_ADDRESS`.

## 4) Configure a Helius Webhook
- **Transaction types**: `NFT_MINT` (and `NFT_COMPRESSED_MINT` if using cNFTs).
- **Accounts to watch**: your **VERIFIED_COLLECTION_ADDRESS**.
- **Webhook URL**: `https://<your-server>/helius` after you deploy.
- Optional secret: set `HELIUS_WEBHOOK_SECRET` in `.env` and Helius for signature verification.

## 5) Run locally
```bash
npm i
cp .env.example .env # fill values
npm run dev
```

## 6) Deploy
Use Render/Railway/Fly/Heroku. Build: `npm i`, Start: `npm start`, add env vars, set Helius webhook to your live URL.

## Notes on accuracy
- Helius parses Solana transactions into **NFT_MINT** events and **getAsset** includes image + name.
- Filter by **Verified Collection** to ensure only your collection triggers.

## Troubleshooting
- Bot permissions in Discord (Send, Embed, Attach).
- Correct Channel ID and collection address.
- Webhook URL reachable from the internet.

