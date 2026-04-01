const axios = require('axios');

const TCG_BASE = 'https://api.tcgplayer.com/v1.39.0';

// Category IDs for common games
const CATEGORY_IDS = {
  'Pokemon': 3,
  'MTG': 1,
  'Yu-Gi-Oh!': 2,
  'Flesh and Blood': 62,
  'Lorcana': 70,
  'One Piece': 74,
};

class TCGPlayerClient {
  constructor() {
    this.accessToken = process.env.TCGPLAYER_ACCESS_TOKEN;
    this.publicKey = process.env.TCGPLAYER_PUBLIC_KEY;
    this.privateKey = process.env.TCGPLAYER_PRIVATE_KEY;
    this.tokenExpiry = null;
  }

  async getToken() {
    // If we have a static token in env, use it
    if (this.accessToken && (!this.tokenExpiry || Date.now() < this.tokenExpiry)) {
      return this.accessToken;
    }

    // Request new token using client credentials
    if (!this.publicKey || !this.privateKey) {
      throw new Error('TCGPlayer API keys not configured. Set TCGPLAYER_PUBLIC_KEY and TCGPLAYER_PRIVATE_KEY in .env');
    }

    const response = await axios.post('https://api.tcgplayer.com/token', new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: this.publicKey,
      client_secret: this.privateKey,
    }), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });

    this.accessToken = response.data.access_token;
    this.tokenExpiry = Date.now() + (response.data.expires_in * 1000) - 60000;
    return this.accessToken;
  }

  async get(path, params = {}) {
    const token = await this.getToken();
    const response = await axios.get(`${TCG_BASE}${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      params,
      timeout: 10000,
    });
    return response.data;
  }

  async post(path, body = {}) {
    const token = await this.getToken();
    const response = await axios.post(`${TCG_BASE}${path}`, body, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      timeout: 10000,
    });
    return response.data;
  }

  // Search for a product by name + category
  async searchProducts(cardName, game, setName = null) {
    const categoryId = CATEGORY_IDS[game];

    const params = {
      q: cardName,
      limit: 20,
    };

    if (setName) params.setName = setName;

    try {
      // Try the catalog search endpoint
      const data = await this.get('/catalog/products', params);
      return data.results || [];
    } catch (err) {
      // Try alternative search
      try {
        const searchBody = {
          filters: [
            { name: 'ProductName', values: [cardName] },
          ],
          limit: 20,
          offset: 0,
          sort: 'Relevance',
        };

        if (categoryId) {
          searchBody.filters.push({ name: 'CategoryId', values: [String(categoryId)] });
        }
        if (setName) {
          searchBody.filters.push({ name: 'SetName', values: [setName] });
        }

        const data = await this.post('/catalog/products/search', searchBody);
        return data.results || [];
      } catch (err2) {
        throw new Error(`TCGPlayer search failed: ${err2.message}`);
      }
    }
  }

  // Get pricing for a product by ID
  async getProductPricing(productId) {
    const data = await this.get(`/pricing/product/${productId}`);
    return data.results || [];
  }

  // Get market prices for a product
  async getMarketPrices(productId) {
    try {
      const data = await this.get(`/pricing/marketprices/${productId}`);
      return data.results || [];
    } catch {
      return [];
    }
  }

  // Get SKUs for a product (variants: normal, foil, etc.)
  async getProductSKUs(productId) {
    try {
      const data = await this.get(`/catalog/products/${productId}/skus`);
      return data.results || [];
    } catch {
      return [];
    }
  }

  // Get pricing by SKU (more specific — normal vs foil)
  async getSKUPricing(skuId) {
    try {
      const data = await this.get(`/pricing/sku/${skuId}`);
      return data.results || [];
    } catch {
      return [];
    }
  }

  // Create a seller listing
  async createListing(productId, { condition, price, quantity = 1, language = 'English' }) {
    // TCGPlayer Inventory API
    const response = await this.post('/inventory', {
      body: [{
        productId: productId,
        skuId: null, // TCGPlayer will match based on condition + printing
        condition: condition, // "Near Mint", "Lightly Played", etc.
        printing: language === 'English' ? 'Normal' : language,
        quantity: quantity,
        price: price,
      }],
    });
    return response;
  }

  // Get seller profile / verify seller status
  async getSellerProfile() {
    return await this.get('/user/account');
  }
}

const client = new TCGPlayerClient();
module.exports = { client, CATEGORY_IDS };
