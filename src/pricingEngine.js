const { applyConditionDiscount } = require('./priceLookup');

/**
 * Calculate a smart suggested listing price based on TCGPlayer data.
 * Priority: median > market > low > null
 */
function calculateSmartPrice(tcgData, cardData) {
  const { tcgMedian, tcgMarket, tcgLow, tcgHigh, foilMedian, foilMarket, foilLow } = tcgData;
  const { condition = 'Near Mint', foil = false, reverseHolo = false } = cardData || {};

  // Use foil pricing if applicable and available
  const useMedian = (foil || reverseHolo) && foilMedian ? foilMedian : tcgMedian;
  const useMarket = (foil || reverseHolo) && foilMarket ? foilMarket : tcgMarket;
  const useLow = (foil || reverseHolo) && foilLow ? foilLow : tcgLow;

  let basePrice = null;
  let strategy = null;
  let sourceLabel = null;

  if (useMedian && useMedian > 0) {
    basePrice = useMedian;
    strategy = 'median';
    sourceLabel = `TCGPlayer median $${useMedian.toFixed(2)}`;
  } else if (useMarket && useMarket > 0) {
    basePrice = useMarket;
    strategy = 'market';
    sourceLabel = `TCGPlayer market price $${useMarket.toFixed(2)}`;
  } else if (useLow && useLow > 0) {
    // If only low is available, add a margin
    basePrice = useLow * 1.15;
    strategy = 'low_plus';
    sourceLabel = `TCGPlayer low $${useLow.toFixed(2)} + 15% margin`;
  } else {
    return null;
  }

  // Apply condition discount if not Near Mint
  let conditionMultiplier = 1.0;
  if (condition !== 'Near Mint') {
    const discountMap = {
      'Lightly Played': 0.80,
      'Moderately Played': 0.64,
      'Heavily Played': 0.40,
      'Damaged': 0.25,
    };
    conditionMultiplier = discountMap[condition] || 1.0;
    basePrice = basePrice * conditionMultiplier;
  }

  // Competitive discount: price slightly below median/market for faster sale
  let competitiveMultiplier = 1.0;
  let competitiveNote = '';

  if (strategy === 'median') {
    competitiveMultiplier = 0.95; // 5% below median
    competitiveNote = '5% below median for faster sale';
  } else if (strategy === 'market') {
    competitiveMultiplier = 1.0; // at market
    competitiveNote = 'at market price';
  }

  let suggested = basePrice * competitiveMultiplier;

  // Minimum price floor
  if (suggested < 0.25) suggested = 0.25;

  // Round to nearest cent, but for cards under $1 keep to nearest cent
  // For cards over $10, round to nearest $0.05 for cleaner pricing
  if (suggested >= 10) {
    suggested = Math.round(suggested / 0.05) * 0.05;
  } else {
    suggested = Math.round(suggested * 100) / 100;
  }

  // Build human-readable explanation
  const parts = [];
  parts.push(`Based on ${sourceLabel}`);
  if (condition !== 'Near Mint') {
    parts.push(`${condition} condition discount (${Math.round(conditionMultiplier * 100)}%)`);
  }
  if (competitiveNote) {
    parts.push(competitiveNote);
  }

  // Add context about the price range
  const rangeNotes = [];
  if (tcgLow) rangeNotes.push(`Low: $${tcgLow.toFixed(2)}`);
  if (useMedian) rangeNotes.push(`Median: $${useMedian.toFixed(2)}`);
  if (useMarket) rangeNotes.push(`Market: $${useMarket.toFixed(2)}`);

  return {
    suggestedPrice: suggested,
    explanation: parts.join(' → '),
    priceRange: rangeNotes.join(' | '),
    strategy,
    breakdown: {
      basePrice: parseFloat(basePrice.toFixed(2)),
      conditionMultiplier,
      competitiveMultiplier,
      finalPrice: suggested,
    },
  };
}

/**
 * Format price for display
 */
function formatPrice(price) {
  if (!price && price !== 0) return 'N/A';
  return `$${parseFloat(price).toFixed(2)}`;
}

/**
 * Build the TCGPlayer listing payload for the Seller API
 */
function buildListingPayload(cardData, pricingData, listingDetails) {
  const { productId, condition } = pricingData;
  const { price, quantity = 1, notes = '' } = listingDetails;

  const conditionCodes = {
    'Near Mint': 'NM',
    'Lightly Played': 'LP',
    'Moderately Played': 'MP',
    'Heavily Played': 'HP',
    'Damaged': 'D',
  };

  const printingIds = {
    normal: 1,
    foil: 2,
    reverseHolo: 3,
    firstEditionFoil: 4,
    firstEdition: 5,
  };

  let printingId = printingIds.normal;
  if (cardData.foil) printingId = printingIds.foil;
  else if (cardData.reverseHolo) printingId = printingIds.reverseHolo;
  else if (cardData.firstEdition) printingId = printingIds.firstEdition;

  return {
    productId,
    conditionId: conditionCodes[cardData.condition] || 'NM',
    printingId,
    quantity,
    price: parseFloat(price).toFixed(2),
    notes: notes.substring(0, 500), // TCGPlayer max 500 chars
  };
}

module.exports = { calculateSmartPrice, formatPrice, buildListingPayload };
