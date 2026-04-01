const Anthropic = require('@anthropic-ai/sdk');

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

async function identifyCards(base64Image, mimeType = 'image/jpeg') {
  const prompt = `You are an expert trading card identifier. Analyze this image and identify EVERY trading card visible.

For EACH card found, return a JSON object with:
- game: "Pokemon" | "Magic: The Gathering" | "Yu-Gi-Oh!" | "One Piece" | "Dragon Ball" | "Lorcana" | "Other"
- cardName: exact card name as printed
- setName: full expansion/set name
- setCode: 3-4 letter set code if visible (e.g., "SVI", "PAL", "LOB")
- cardNumber: number as printed (e.g., "123/193", "SWSH123")
- rarity: "Common" | "Uncommon" | "Rare" | "Holo Rare" | "Ultra Rare" | "Secret Rare" | "Art Rare" | "Special Art Rare" | "Illustration Rare" | "Hyper Rare" | "Full Art"
- condition: "Near Mint" | "Lightly Played" | "Moderately Played" | "Heavily Played" | "Damaged"
- conditionNotes: specific observations (whitening on edges, scratches, centering issues, etc.)
- foil: true/false (look for holographic patterns, rainbow sheen)
- reverseHolo: true/false (for Pokemon — body is holo but art is not)
- firstEdition: true/false (Yu-Gi-Oh! — look for "1st Edition" stamp)
- language: "English" | "Japanese" | "Korean" | "Chinese" | "French" | "German" | "Italian" | "Spanish" | "Portuguese"
- position: "top-left" | "top-center" | "top-right" | "middle-left" | "center" | "middle-right" | "bottom-left" | "bottom-center" | "bottom-right" | or just describe position
- confidence: 0.0-1.0

IMPORTANT recognition tips:
- Look at the SET SYMBOL (usually bottom right of art or bottom of card) to identify the expansion
- Look for the CARD NUMBER (usually bottom left or bottom right)
- Check RARITY by the set symbol color: circle=Common, diamond=Uncommon, star=Rare, star+holo=Ultra Rare
- For Pokemon: check if it's V, VMAX, VSTAR, ex, GX, EX, Full Art, Alt Art, Trainer Gallery
- For MTG: check card frame style, mana cost, set symbol shape
- For Yu-Gi-Oh!: check if 1st Edition, Limited Edition, Unlimited
- For condition: zoom into edges for whitening, surface for scratches, centering of art within border

Return a JSON array of ALL cards found: { "cards": [...], "totalFound": N }
If only one card is visible, still return an array with one element.`;

  const response = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 4096,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: mimeType,
              data: base64Image,
            },
          },
          {
            type: 'text',
            text: prompt,
          },
        ],
      },
    ],
  });

  const text = response.content[0].text.trim();
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  let result;
  try {
    result = JSON.parse(cleaned);
  } catch (e) {
    throw new Error(`Card identification failed to parse: ${text.substring(0, 200)}`);
  }

  // Handle if Claude returned a flat array or single card
  if (Array.isArray(result)) {
    result = { cards: result, totalFound: result.length };
  } else if (result.cardName) {
    result = { cards: [result], totalFound: 1 };
  }

  if (!result.cards || !Array.isArray(result.cards)) {
    throw new Error('Unexpected response format from card identification');
  }

  // Normalize boolean fields on each card
  result.cards = result.cards.map(card => ({
    ...card,
    foil: Boolean(card.foil),
    reverseHolo: Boolean(card.reverseHolo),
    firstEdition: Boolean(card.firstEdition),
    confidence: parseFloat(card.confidence) || 0,
  }));

  result.totalFound = result.cards.length;
  return result;
}

module.exports = { identifyCards };
