require('dotenv').config();

const express = require('express');
const multer = require('multer');
const path = require('path');
const sharp = require('sharp');

const { identifyCards } = require('./src/cardIdentifier');
const { lookupCardPricing } = require('./src/priceLookup');
const { calculateSmartPrice, formatPrice, buildListingPayload } = require('./src/pricingEngine');
const { client: tcgClient } = require('./src/tcgplayer');

const app = express();
const PORT = process.env.PORT || 3001;

// Multer: memory storage, accept images
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files are accepted'));
  },
});

app.use(express.json());
app.use(express.static('public'));

// ─── POST /api/identify ───────────────────────────────────────────────────────
// Upload a card photo → Claude Vision identifies all cards → returns array
app.post('/api/identify', upload.single('card'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image uploaded' });
    }

    const resized = await sharp(req.file.buffer)
      .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();

    const base64 = resized.toString('base64');
    const result = await identifyCards(base64, 'image/jpeg');

    res.json({ success: true, cards: result.cards, totalFound: result.totalFound });
  } catch (err) {
    console.error('[/api/identify]', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/price ──────────────────────────────────────────────────────────
// Given identified card data → look up TCGPlayer pricing
app.post('/api/price', async (req, res) => {
  try {
    const cardData = req.body;

    if (!cardData.cardName) {
      return res.status(400).json({ error: 'cardName is required' });
    }

    const pricing = await lookupCardPricing(cardData);
    const smartPrice = calculateSmartPrice(pricing, cardData);

    res.json({
      success: true,
      pricing: {
        ...pricing,
        tcgLowFormatted: formatPrice(pricing.tcgLow),
        tcgMedianFormatted: formatPrice(pricing.tcgMedian),
        tcgMarketFormatted: formatPrice(pricing.tcgMarket),
        tcgHighFormatted: formatPrice(pricing.tcgHigh),
      },
      smartPrice,
    });
  } catch (err) {
    console.error('[/api/price]', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/analyze ────────────────────────────────────────────────────────
// Combined endpoint: upload photo → identify → price → return everything
app.post('/api/analyze', upload.single('card'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image uploaded' });
    }

    // Step 1: Resize
    const resized = await sharp(req.file.buffer)
      .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();

    const base64 = resized.toString('base64');

    // Step 2: Identify all cards in the photo
    const { cards, totalFound } = await identifyCards(base64, 'image/jpeg');

    // Step 3: Price lookup for each card in parallel
    const cardResults = await Promise.all(cards.map(async (card) => {
      try {
        const pricing = await lookupCardPricing(card);
        const smartPrice = calculateSmartPrice(pricing, card);
        return {
          card,
          pricing: {
            ...pricing,
            tcgLowFormatted: formatPrice(pricing.tcgLow),
            tcgMedianFormatted: formatPrice(pricing.tcgMedian),
            tcgMarketFormatted: formatPrice(pricing.tcgMarket),
            tcgHighFormatted: formatPrice(pricing.tcgHigh),
          },
          smartPrice,
        };
      } catch (pricingErr) {
        console.error(`[/api/analyze] pricing error for "${card.cardName}":`, pricingErr.message);
        const emptyPricing = {
          source: 'error', productId: null, tcgLow: null, tcgMedian: null, tcgMarket: null, tcgHigh: null,
          tcgLowFormatted: 'N/A', tcgMedianFormatted: 'N/A', tcgMarketFormatted: 'N/A', tcgHighFormatted: 'N/A',
        };
        return { card, pricing: emptyPricing, smartPrice: null };
      }
    }));

    res.json({
      success: true,
      cards: cardResults,
      totalFound,
    });
  } catch (err) {
    console.error('[/api/analyze]', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/list ───────────────────────────────────────────────────────────
// Create a TCGPlayer listing (requires seller account)
app.post('/api/list', async (req, res) => {
  try {
    const { cardData, pricingData, listingDetails, testMode } = req.body;

    if (!cardData || !pricingData || !listingDetails) {
      return res.status(400).json({ error: 'cardData, pricingData, and listingDetails are required' });
    }

    if (!listingDetails.price || isNaN(parseFloat(listingDetails.price))) {
      return res.status(400).json({ error: 'Valid price is required' });
    }

    const payload = buildListingPayload(cardData, pricingData, listingDetails);

    if (testMode) {
      // Test mode: return what would be posted without actually posting
      return res.json({
        success: true,
        testMode: true,
        message: 'Test mode — listing NOT posted to TCGPlayer',
        listing: {
          ...payload,
          cardName: cardData.cardName,
          setName: cardData.setName,
          game: cardData.game,
          rarity: cardData.rarity,
          condition: cardData.condition,
          price: `$${parseFloat(listingDetails.price).toFixed(2)}`,
          tcgPlayerUrl: pricingData.url || 'N/A',
        },
      });
    }

    // Live posting
    if (!process.env.TCGPLAYER_ACCESS_TOKEN && (!process.env.TCGPLAYER_PUBLIC_KEY || !process.env.TCGPLAYER_PRIVATE_KEY)) {
      return res.status(400).json({
        error: 'TCGPlayer API credentials not configured. Add TCGPLAYER_PUBLIC_KEY and TCGPLAYER_PRIVATE_KEY to .env',
      });
    }

    if (!pricingData.productId) {
      return res.status(400).json({
        error: 'Cannot post listing: no TCGPlayer product ID found for this card. Try searching manually.',
      });
    }

    const result = await tcgClient.createListing(pricingData.productId, {
      condition: cardData.condition,
      price: parseFloat(listingDetails.price),
      quantity: parseInt(listingDetails.quantity) || 1,
      language: cardData.language || 'English',
    });

    res.json({
      success: true,
      testMode: false,
      message: 'Listing posted to TCGPlayer!',
      listing: result,
    });

  } catch (err) {
    console.error('[/api/list]', err.message);

    // Seller API errors often have useful detail
    if (err.response?.data) {
      return res.status(err.response.status || 500).json({
        error: err.response.data?.errors?.[0] || err.message,
        detail: err.response.data,
      });
    }

    res.status(500).json({ error: err.message });
  }
});

// ─── GET /api/health ──────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    anthropic: !!process.env.ANTHROPIC_API_KEY,
    tcgplayer: !!(process.env.TCGPLAYER_ACCESS_TOKEN || process.env.TCGPLAYER_PUBLIC_KEY),
  });
});

// ─── Catch-all → serve index.html ─────────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`TCGPlayer Lister running at http://localhost:${PORT}`);
  console.log(`Anthropic key: ${process.env.ANTHROPIC_API_KEY ? '✓ set' : '✗ missing'}`);
  console.log(`TCGPlayer key: ${process.env.TCGPLAYER_ACCESS_TOKEN || process.env.TCGPLAYER_PUBLIC_KEY ? '✓ set' : '⚠ not set (price lookup will use public fallback)'}`);
});
