const Anthropic = require('@anthropic-ai/sdk');

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

async function identifyCard(base64Image, mimeType = 'image/jpeg') {
  const prompt = `You are an expert trading card grader and identifier. Analyze this trading card image carefully.

Return ONLY a valid JSON object with no markdown, no code blocks, no extra text:
{
  "game": "Pokemon|MTG|Yu-Gi-Oh!|Flesh and Blood|Lorcana|One Piece|Other",
  "cardName": "exact card name as printed on the card",
  "setName": "expansion or set name (e.g. Scarlet & Violet - Paldea Evolved)",
  "setCode": "short set code if visible (e.g. PAL, SVI, M21)",
  "cardNumber": "number as printed (e.g. 123/193 or SV001/SV122)",
  "rarity": "Common|Uncommon|Rare|Holo Rare|Reverse Holo|Ultra Rare|Secret Rare|Full Art|Alt Art|Rainbow Rare|Gold Rare|Mythic Rare|Rare Holo V|Rare Holo VMAX|Illustration Rare|Special Illustration Rare",
  "condition": "Near Mint|Lightly Played|Moderately Played|Heavily Played|Damaged",
  "foil": true or false,
  "reverseHolo": true or false,
  "firstEdition": true or false,
  "shadowless": true or false,
  "language": "English|Japanese|Korean|Chinese|French|German|Italian|Spanish|Portuguese",
  "variant": "any special variant like 'Prerelease Stamp', 'Judge Promo', 'Theme Deck', null if standard",
  "conditionNotes": "specific visible issues: whitening on edges, surface scratches, creases, print lines, ink spots — be specific or say 'No visible damage'",
  "confidence": 0.0 to 1.0,
  "identificationNotes": "any uncertainty or caveats about the identification"
}

Condition grading guide:
- Near Mint (NM): Nearly perfect, minimal to no wear
- Lightly Played (LP): Minor edge wear, very light scuffs, no creases
- Moderately Played (MP): Noticeable edge wear, light scuffs, minor creases
- Heavily Played (HP): Heavy wear, significant creases or scuffs
- Damaged (D): Severe damage, tears, heavy creases, writing

Be as specific as possible about the set and printing. For Pokemon, include the exact set name. For MTG, include the set edition. For Yu-Gi-Oh!, note if it's 1st Edition, Unlimited, or Limited.`;

  const response = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 1024,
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

  // Strip markdown code blocks if Claude wrapped it anyway
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  let card;
  try {
    card = JSON.parse(cleaned);
  } catch (e) {
    throw new Error(`Card identification failed to parse: ${text.substring(0, 200)}`);
  }

  // Normalize boolean fields that might come back as strings
  card.foil = Boolean(card.foil);
  card.reverseHolo = Boolean(card.reverseHolo);
  card.firstEdition = Boolean(card.firstEdition);
  card.shadowless = Boolean(card.shadowless);
  card.confidence = parseFloat(card.confidence) || 0;

  return card;
}

module.exports = { identifyCard };
