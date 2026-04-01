# TCGPlayer Lister

Snap a photo of a trading card → Claude Vision identifies it → app looks up the price on TCGPlayer → post a listing.

Works on your phone. Supports Pokemon, Magic: The Gathering, Yu-Gi-Oh!, Lorcana, Flesh and Blood, and One Piece.

---

## What it does

1. You open the app on your phone and tap the camera button
2. Take a photo of your card
3. Claude Vision reads the card and identifies: name, set, card number, rarity, condition, foil status, language
4. The app looks up current pricing on TCGPlayer (low, median, market price)
5. It suggests a listing price (5% below median for a fast sale)
6. You review everything, adjust if needed, tap **Post to TCGPlayer**

---

## API Keys You Need

### 1. Anthropic (Claude Vision) — Required

Used to identify the card from the photo.

1. Go to [console.anthropic.com](https://console.anthropic.com/settings/keys)
2. Create an account or log in
3. Click **Create Key** → copy the key
4. Paste it into `.env` as `ANTHROPIC_API_KEY`

Cost: roughly $0.01–$0.03 per card identified (Claude Vision)

---

### 2. TCGPlayer API — Optional but recommended

Used to look up official pricing data.

1. Go to [developer.tcgplayer.com](https://developer.tcgplayer.com/)
2. Register for an API key
3. You'll receive a **Public Key** and **Private Key**
4. Paste both into `.env`

**No TCGPlayer keys?** The app will fall back to scraping TCGPlayer's public website for pricing. This works but is less reliable.

**To post listings** you also need a TCGPlayer seller account:
1. Log in to TCGPlayer
2. Go to **Sell → Become a Seller**
3. Complete seller verification

---

## Setup (Local)

**Double-click `setup.bat`** — it installs dependencies and opens `.env` in Notepad for you to add API keys.

Or manually:

```bash
npm install
cp .env.example .env
# Edit .env with your API keys
npm start
```

Then open **http://localhost:3001** on your computer, or use your phone on the same WiFi.

To access from your phone on the same network:
1. Find your computer's local IP (run `ipconfig` → look for IPv4 Address)
2. Open `http://192.168.x.x:3001` on your phone

---

## Deploy to Railway

Railway is the easiest way to get this online so you can use it from anywhere.

1. Install Railway CLI or go to [railway.app](https://railway.app)
2. Create a new project → **Deploy from GitHub Repo**
3. Connect your GitHub and push this folder
4. In Railway dashboard → **Variables** tab, add:
   - `ANTHROPIC_API_KEY`
   - `TCGPLAYER_PUBLIC_KEY`
   - `TCGPLAYER_PRIVATE_KEY`
5. Railway auto-detects Node.js and deploys
6. Your app gets a public URL — open it on your phone

---

## Test Mode

The **Test toggle** in the top right is on by default.

When Test Mode is ON:
- The app identifies cards and looks up prices normally
- When you tap "Post", it shows you exactly what would be posted — but does NOT actually create the listing
- Great for testing before you have a seller account, or just for price lookups

Turn Test Mode OFF to actually post listings (requires TCGPlayer seller account).

---

## Condition Grading Guide

| Grade | Code | Description |
|-------|------|-------------|
| Near Mint | NM | Nearly perfect, minimal wear |
| Lightly Played | LP | Minor edge wear, very light scuffs |
| Moderately Played | MP | Noticeable edge wear, light scuffs, minor creases |
| Heavily Played | HP | Heavy wear, significant creases or scuffs |
| Damaged | D | Tears, heavy creases, writing on card |

Claude estimates condition from the photo, but you should always verify — especially if the card is worth more than a few dollars.

---

## Pricing Logic

The app uses this priority order:

1. **TCGPlayer Median** — the middle price of all active listings. Best signal for what a card actually sells for.
2. **TCGPlayer Market Price** — weighted average of recent sales. Also very reliable.
3. **TCGPlayer Low** — lowest current listing + 15% margin. Used as a fallback.

The suggested price is **5% below median** to get a faster sale. You can always edit it.

Condition discounts applied automatically:
- Near Mint: no discount
- Lightly Played: 20% off
- Moderately Played: 36% off
- Heavily Played: 60% off
- Damaged: 75% off

---

## File Structure

```
tcgplayer-lister/
├── server.js              Express API server
├── src/
│   ├── cardIdentifier.js  Claude Vision card ID
│   ├── tcgplayer.js       TCGPlayer API client
│   ├── priceLookup.js     Price search + fallback scraper
│   └── pricingEngine.js   Smart pricing logic
└── public/
    ├── index.html         Mobile-first UI
    ├── style.css          Dark theme
    └── app.js             Frontend logic
```

---

## Troubleshooting

**"Card identification failed"** — Check that `ANTHROPIC_API_KEY` is set in `.env` and is valid.

**Prices show as "—"** — Either TCGPlayer API keys aren't set (app will try public fallback), or the card wasn't found. Try clicking "Refresh Price Lookup" after editing the card name/set.

**"Cannot post listing: no product ID"** — The card wasn't matched to a TCGPlayer product. The pricing lookup found price data but couldn't pin down the exact product ID needed to create a listing. In this case, post manually on TCGPlayer.

**App won't start** — Make sure Node.js 18+ is installed (`node --version`) and run `npm install`.
