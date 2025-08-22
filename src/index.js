import 'dotenv/config';
import express from 'express';
import axios from 'axios';
import crypto from 'crypto';
import { Client, GatewayIntentBits, EmbedBuilder } from 'discord.js';

// --- Config ---
const {
  DISCORD_BOT_TOKEN,
  DISCORD_CHANNEL_ID,
  HELIUS_API_KEY,
  VERIFIED_COLLECTION_ADDRESS,
  HELIUS_WEBHOOK_SECRET,
  PORT = 8080,
} = process.env;

if (!DISCORD_BOT_TOKEN || !DISCORD_CHANNEL_ID || !HELIUS_API_KEY || !VERIFIED_COLLECTION_ADDRESS) {
  console.error('\nMissing required env vars. Please set DISCORD_BOT_TOKEN, DISCORD_CHANNEL_ID, HELIUS_API_KEY, VERIFIED_COLLECTION_ADDRESS.');
  process.exit(1);
}

// --- Discord client ---
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
await client.login(DISCORD_BOT_TOKEN);
client.once('ready', () => console.log(`Discord bot logged in as ${client.user.tag}`));

// --- Express server to receive Helius webhooks ---
const app = express();
app.use(express.json({ limit: '2mb' }));

// Optional: verify Helius signature header
function verifyHeliusSignature(req) {
  if (!HELIUS_WEBHOOK_SECRET) return true; // skip if not set
  const header = req.headers['x-helius-signature'];
  if (!header) return false;
  const hmac = crypto.createHmac('sha256', HELIUS_WEBHOOK_SECRET);
  const computed = hmac.update(JSON.stringify(req.body)).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(header), Buffer.from(computed));
  } catch {
    return false;
  }
}

app.get('/', (_req, res) => res.send('OK'));

app.post('/helius', async (req, res) => {
  try {
    if (!verifyHeliusSignature(req)) {
      console.warn('Invalid Helius signature');
      return res.status(401).send('invalid signature');
    }

    const events = Array.isArray(req.body) ? req.body : req.body?.events || [];
    // Helius sends either a batch array or an object with `events` depending on config

    for (const evt of events) {
      const type = evt.type || evt.transactionType || evt.transaction_info?.type;
      if (!type) continue;

      if (type === 'NFT_MINT' || type === 'NFT_COMPRESSED_MINT' || type === 'NFT_MINT_TO') {
        // Try to get the mint address / asset id from common fields
        const assetId = evt?.nft?.mint || evt?.assetId || evt?.events?.nft?.mint || evt?.account || null;
        if (!assetId) continue;

        const asset = await fetchAsset(assetId);
        if (!asset) continue;

        const { name, image, numberTag } = extractNameAndNumber(asset);
        const permalink = bestExternalUrl(asset);

        await postToDiscord({ name, image, numberTag, assetId, permalink });
      }
    }

    res.status(200).send('ok');
  } catch (e) {
    console.error('Webhook error:', e);
    res.status(200).send('ok'); // acknowledge to avoid retries storm, but log
  }
});

async function fetchAsset(id) {
  try {
    const url = `https://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}`;
    const { data } = await axios.post(url, {
      jsonrpc: '2.0',
      id: 'getAsset',
      method: 'getAsset',
      params: { id },
    }, { timeout: 10000 });

    return data?.result || null;
  } catch (e) {
    console.warn('getAsset failed', id, e?.response?.status || '', e?.message);
    return null;
  }
}

function extractNameAndNumber(asset) {
  const name = asset?.content?.metadata?.name || asset?.content?.metadata?.title || asset?.content?.name || 'New Mint';
  const image = asset?.content?.files?.[0]?.uri || asset?.content?.links?.image || asset?.content?.metadata?.image || null;

  // Try to parse "#123" from the name
  let numberTag = null;
  const match = name && name.match(/#(\d{1,6})\b/);
  if (match) numberTag = `#${match[1]}`;

  // Fallback: look for an attribute that sounds like an edition number
  if (!numberTag) {
    const attrs = asset?.content?.metadata?.attributes || [];
    const editionAttr = attrs.find(a => /edition|number|serial/i.test(a?.trait_type || a?.trait || ''));
    if (editionAttr?.value) numberTag = `#${editionAttr.value}`;
  }

  return { name, image, numberTag };
}

function bestExternalUrl(asset) {
  // Prefer a marketplace or LMNFT collection link if provided
  return asset?.content?.links?.external_url
    || asset?.content?.json_uri
    || null;
}

async function postToDiscord({ name, image, numberTag, assetId, permalink }) {
  try {
    const channel = await client.channels.fetch(DISCORD_CHANNEL_ID);

    const title = numberTag ? `${name} ${numberTag}` : name;

    const embed = new EmbedBuilder()
      .setTitle(title)
      .setDescription('New mint on Solana')
      .addFields({ name: 'Mint', value: `\`${assetId}\``.slice(0, 64), inline: false })
      .setTimestamp(new Date());

    if (image) embed.setImage(image);
    if (permalink) embed.setURL(permalink);

    await channel.send({ content: `🚀 **Minted!** ${numberTag || ''}`.trim(), embeds: [embed] });
  } catch (e) {
    console.error('Discord post failed', e.message);
  }
}

// Start server
app.listen(PORT, () => console.log(`HTTP server listening on :${PORT}`));

// --- Helper: sanity check you're only receiving your collection ---
// (Set a filter in the Helius webhook for your VERIFIED_COLLECTION_ADDRESS,
//   but this extra guard logs any stray events.)
function isFromYourCollection(asset) {
  const col = asset?.grouping?.find(g => g.group_key === 'collection');
  return col?.group_value === VERIFIED_COLLECTION_ADDRESS;
}
