const { client } = require('./tcgplayer');
const axios = require('axios');

// Condition codes used by TCGPlayer API
const CONDITION_MAP = {
  'Near Mint': 'NM',
  'Lightly Played': 'LP',
  'Moderately Played': 'MP',
  'Heavily Played': 'HP',
  'Damaged': 'D',
};

// Printing/variant codes
const PRINTING_MAP = {
  normal: 1,
  foil: 2,
  'reverse holo': 3,
  '1st edition foil': 4,
  '1st edition': 5,
  unlimited: 1,
};

async function lookupCardPricing(cardData) {
  const { cardName, game, setName, cardNumber, foil, reverseHolo, firstEdition, condition } = cardData;

  let result = {
    productId: null,
    productName: null,
    setName: null,
    cardNumber: null,
    game,
    condition,
    tcgLow: null,
    tcgMedian: null,
    tcgMarket: null,
    tcgHigh: null,
    directLow: null,
    foilLow: null,
    foilMedian: null,
    foilMarket: null,
    url: null,
    source: 'tcgplayer_api',
    rawProducts: [],
  };

  // Try TCGPlayer API first
  try {
    const products = await client.searchProducts(cardName, game, setName);
    result.rawProducts = products;

    if (!products || products.length === 0) {
      console.log(`[priceLookup] No products found for "${cardName}" — falling back to scrape`);
      return await fallbackPriceLookup(cardData, result);
    }

    // Find best matching product
    const match = findBestMatch(products, cardData);
    if (!match) {
      return await fallbackPriceLookup(cardData, result);
    }

    result.productId = match.productId;
    result.productName = match.name;
    result.setName = match.setName || setName;
    result.cardNumber = match.number || cardNumber;
    result.url = match.url || buildTCGPlayerURL(cardName, setName);

    // Get pricing
    const pricingData = await client.getProductPricing(match.productId);

    // pricingData is an array of price objects for different printings
    // printingType: 1 = normal, 2 = foil
    const targetPrinting = foil ? 2 : reverseHolo ? 3 : 1;

    const pricing = pricingData.find(p => p.printingType === targetPrinting)
      || pricingData.find(p => p.printingType === 1)
      || pricingData[0];

    if (pricing) {
      result.tcgLow = pricing.lowPrice;
      result.tcgMedian = pricing.midPrice;
      result.tcgMarket = pricing.marketPrice;
      result.tcgHigh = pricing.highPrice;
      result.directLow = pricing.directLowPrice;
    }

    // If foil, also get foil pricing separately
    if (foil || reverseHolo) {
      const foilPricing = pricingData.find(p => p.printingType === 2);
      if (foilPricing) {
        result.foilLow = foilPricing.lowPrice;
        result.foilMedian = foilPricing.midPrice;
        result.foilMarket = foilPricing.marketPrice;
      }
    }

    return result;

  } catch (err) {
    console.error('[priceLookup] TCGPlayer API error:', err.message);
    return await fallbackPriceLookup(cardData, result);
  }
}

function findBestMatch(products, cardData) {
  const { cardName, setName, cardNumber } = cardData;
  const nameLower = cardName.toLowerCase();
  const setLower = setName ? setName.toLowerCase() : '';

  let scored = products.map(p => {
    let score = 0;
    const pName = (p.name || '').toLowerCase();
    const pSet = (p.setName || '').toLowerCase();
    const pNum = (p.number || '');

    // Name match
    if (pName === nameLower) score += 100;
    else if (pName.includes(nameLower) || nameLower.includes(pName)) score += 50;

    // Set match
    if (setLower && pSet === setLower) score += 40;
    else if (setLower && (pSet.includes(setLower) || setLower.includes(pSet))) score += 20;

    // Card number match (strongest signal)
    if (cardNumber && pNum === cardNumber) score += 60;

    return { product: p, score };
  });

  scored.sort((a, b) => b.score - a.score);

  if (scored.length === 0 || scored[0].score === 0) return null;
  return scored[0].product;
}

// Fallback: scrape TCGPlayer public product page for pricing
async function fallbackPriceLookup(cardData, existingResult) {
  const { cardName, setName, game } = cardData;

  existingResult.source = 'tcgplayer_scrape';

  try {
    // Use TCGPlayer's internal search API (undocumented but public)
    const searchUrl = 'https://mpapi.tcgplayer.com/v2/search/request';
    const searchBody = {
      algorithm: 'sales_exp_fields_experiment',
      from: 0,
      size: 10,
      filters: {
        term: {
          productLineName: getProductLineName(game),
        },
        range: {},
        match: {},
      },
      listingSearch: {
        filters: {
          term: {},
          range: {},
          exclude: { channelExclusion: 0 },
        },
      },
      context: {
        shippingCountry: 'US',
        cart: {},
      },
      settings: { useFuzzySearch: true },
      sort: {},
    };

    if (setName) {
      searchBody.filters.term.setName = [setName];
    }

    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Origin': 'https://www.tcgplayer.com',
      'Referer': 'https://www.tcgplayer.com/',
    };

    const searchResp = await axios.post(
      `${searchUrl}?q=${encodeURIComponent(cardName)}&isList=false`,
      searchBody,
      { headers, timeout: 10000 }
    );

    const results = searchResp.data?.results?.[0]?.hits || [];

    if (results.length === 0) {
      existingResult.source = 'not_found';
      return existingResult;
    }

    const hit = results[0];
    existingResult.productId = hit.productId;
    existingResult.productName = hit.productName;
    existingResult.setName = hit.setName || setName;
    existingResult.url = `https://www.tcgplayer.com/product/${hit.productId}`;

    // Get detailed pricing from the market price endpoint
    if (hit.productId) {
      try {
        const priceResp = await axios.get(
          `https://mpapi.tcgplayer.com/v2/product/${hit.productId}/pricepoints`,
          { headers, timeout: 8000 }
        );

        const priceData = priceResp.data;
        if (priceData) {
          existingResult.tcgLow = priceData.low || hit.lowestSalePrice;
          existingResult.tcgMedian = priceData.median || hit.median;
          existingResult.tcgMarket = priceData.market || hit.marketPrice;
          existingResult.tcgHigh = priceData.high;
          existingResult.directLow = priceData.directLow;
        } else {
          // Use data from search hit
          existingResult.tcgLow = hit.lowestSalePrice;
          existingResult.tcgMarket = hit.marketPrice;
        }
      } catch {
        existingResult.tcgLow = hit.lowestSalePrice;
        existingResult.tcgMarket = hit.marketPrice;
      }
    }

    return existingResult;

  } catch (err) {
    console.error('[priceLookup] Fallback scrape error:', err.message);
    existingResult.source = 'error';
    existingResult.error = err.message;
    return existingResult;
  }
}

function getProductLineName(game) {
  const map = {
    'Pokemon': ['pokemon'],
    'MTG': ['magic'],
    'Yu-Gi-Oh!': ['yugioh'],
    'Flesh and Blood': ['flesh-and-blood'],
    'Lorcana': ['disney-lorcana'],
    'One Piece': ['one-piece-card-game'],
  };
  return map[game] || [];
}

function buildTCGPlayerURL(cardName, setName) {
  const name = encodeURIComponent(cardName.toLowerCase().replace(/\s+/g, '-'));
  return `https://www.tcgplayer.com/search/all/product?q=${encodeURIComponent(cardName)}`;
}

// Apply condition discount to price
function applyConditionDiscount(price, condition) {
  const discounts = {
    'Near Mint': 1.0,
    'Lightly Played': 0.80,
    'Moderately Played': 0.64,
    'Heavily Played': 0.40,
    'Damaged': 0.25,
  };
  return price * (discounts[condition] || 1.0);
}

module.exports = { lookupCardPricing, applyConditionDiscount, CONDITION_MAP };
