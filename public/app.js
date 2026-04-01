/* ── TCGPlayer Lister — Frontend Logic ────────────────────────────────────── */

const LOADING_MESSAGES = [
  ['Scanning card...', ''],
  ['Identifying card...', 'Analyzing artwork, set symbol, card text...'],
  ['Checking rarity...', 'Looking for holo patterns and set indicators...'],
  ['Looking up prices...', 'Searching TCGPlayer database...'],
  ['Calculating best price...', 'Comparing low, median, and market data...'],
  ['Almost done...', 'Preparing your listing...'],
];

let currentCardData = null;
let currentPricingData = null;
let loadingStep = 0;
let loadingTimer = null;

// ── DOM refs ──────────────────────────────────────────────────────────────────
const fileInput       = document.getElementById('fileInput');
const previewSection  = document.getElementById('previewSection');
const cameraSection   = document.getElementById('cameraSection');
const loadingSection  = document.getElementById('loadingSection');
const resultsSection  = document.getElementById('resultsSection');
const previewImg      = document.getElementById('previewImg');
const loadingMsg      = document.getElementById('loadingMsg');
const loadingSteps    = document.getElementById('loadingSteps');
const retakeBtn       = document.getElementById('retakeBtn');
const testModeToggle  = document.getElementById('testMode');
const testModeNotice  = document.getElementById('testModeNotice');
const postBtn         = document.getElementById('postBtn');
const postBtnLabel    = document.getElementById('postBtnLabel');
const toast           = document.getElementById('toast');
const refreshPriceBtn = document.getElementById('refreshPriceBtn');

// Field refs
const fields = {
  game:           document.getElementById('fieldGame'),
  cardName:       document.getElementById('fieldCardName'),
  setName:        document.getElementById('fieldSetName'),
  cardNumber:     document.getElementById('fieldCardNumber'),
  rarity:         document.getElementById('fieldRarity'),
  condition:      document.getElementById('fieldCondition'),
  language:       document.getElementById('fieldLanguage'),
  foil:           document.getElementById('fieldFoil'),
  reverseHolo:    document.getElementById('fieldReverseHolo'),
  firstEdition:   document.getElementById('fieldFirstEdition'),
  shadowless:     document.getElementById('fieldShadowless'),
  conditionNotes: document.getElementById('fieldConditionNotes'),
  quantity:       document.getElementById('fieldQuantity'),
  notes:          document.getElementById('fieldNotes'),
  listingPrice:   document.getElementById('listingPrice'),
};

// ── Event listeners ───────────────────────────────────────────────────────────
fileInput.addEventListener('change', handleFileSelected);
retakeBtn.addEventListener('click', resetToCamera);
postBtn.addEventListener('click', handlePost);
refreshPriceBtn.addEventListener('click', handleRefreshPrice);
testModeToggle.addEventListener('change', updateTestModeUI);
fields.condition.addEventListener('change', handleConditionChange);

// Auto-update price when user changes condition
fields.condition.addEventListener('change', () => {
  if (currentPricingData) {
    const smart = calculateClientSidePrice(currentPricingData, getFormData());
    if (smart) applySmartPrice(smart);
  }
});

// ── File selection ────────────────────────────────────────────────────────────
function handleFileSelected(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (ev) => {
    previewImg.src = ev.target.result;
    showSection('preview');
    analyzeCard(file);
  };
  reader.readAsDataURL(file);
}

// ── Analyze card (identify + price) ──────────────────────────────────────────
async function analyzeCard(file) {
  showSection('loading');
  startLoadingAnimation();

  const formData = new FormData();
  formData.append('card', file);

  try {
    const resp = await fetch('/api/analyze', {
      method: 'POST',
      body: formData,
    });

    const data = await resp.json();

    stopLoadingAnimation();

    if (!resp.ok || !data.success) {
      throw new Error(data.error || 'Analysis failed');
    }

    currentCardData = data.card;
    currentPricingData = data.pricing;

    populateCardFields(data.card);
    populatePricingPanel(data.pricing, data.smartPrice);
    showSection('results');

  } catch (err) {
    stopLoadingAnimation();
    showSection('preview');
    showToast('Error: ' + err.message, 'error');
  }
}

// ── Refresh price ─────────────────────────────────────────────────────────────
async function handleRefreshPrice() {
  refreshPriceBtn.textContent = '⏳ Looking up...';
  refreshPriceBtn.disabled = true;

  try {
    const resp = await fetch('/api/price', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(getFormData()),
    });

    const data = await resp.json();

    if (!resp.ok || !data.success) throw new Error(data.error || 'Price lookup failed');

    currentPricingData = data.pricing;
    populatePricingPanel(data.pricing, data.smartPrice);
    showToast('Prices updated', 'success');

  } catch (err) {
    showToast('Price lookup failed: ' + err.message, 'error');
  } finally {
    refreshPriceBtn.textContent = '🔄 Refresh Price Lookup';
    refreshPriceBtn.disabled = false;
  }
}

// ── Populate card identification fields ───────────────────────────────────────
function populateCardFields(card) {
  setSelectValue(fields.game, card.game);
  fields.cardName.value         = card.cardName || '';
  fields.setName.value          = card.setName || '';
  fields.cardNumber.value       = card.cardNumber || '';
  setSelectValue(fields.rarity, card.rarity);
  setSelectValue(fields.condition, card.condition);
  setSelectValue(fields.language, card.language || 'English');
  fields.foil.checked           = Boolean(card.foil);
  fields.reverseHolo.checked    = Boolean(card.reverseHolo);
  fields.firstEdition.checked   = Boolean(card.firstEdition);
  fields.shadowless.checked     = Boolean(card.shadowless);
  fields.conditionNotes.value   = card.conditionNotes || '';

  // Set confidence badge
  const badge = document.getElementById('confidenceBadge');
  const conf = parseFloat(card.confidence) || 0;
  if (conf >= 0.8) {
    badge.textContent = `${Math.round(conf * 100)}% confident`;
    badge.className = 'confidence-badge high';
  } else if (conf >= 0.5) {
    badge.textContent = `${Math.round(conf * 100)}% confident`;
    badge.className = 'confidence-badge medium';
  } else {
    badge.textContent = conf > 0 ? `${Math.round(conf * 100)}% confident` : 'Low confidence';
    badge.className = 'confidence-badge low';
  }
}

// ── Populate pricing panel ────────────────────────────────────────────────────
function populatePricingPanel(pricing, smartPrice) {
  document.getElementById('priceLow').textContent    = pricing.tcgLowFormatted    || '—';
  document.getElementById('priceMedian').textContent = pricing.tcgMedianFormatted || '—';
  document.getElementById('priceMarket').textContent = pricing.tcgMarketFormatted || '—';
  document.getElementById('priceHigh').textContent   = pricing.tcgHighFormatted   || '—';

  const sourceBadge = document.getElementById('sourceBadge');
  if (pricing.source === 'tcgplayer_api') {
    sourceBadge.textContent = 'API';
  } else if (pricing.source === 'tcgplayer_scrape') {
    sourceBadge.textContent = 'Web';
  } else if (pricing.source === 'not_found') {
    sourceBadge.textContent = 'Not Found';
  } else {
    sourceBadge.textContent = pricing.source || '?';
  }

  if (smartPrice) {
    applySmartPrice(smartPrice);
  } else if (!pricing.tcgMedian && !pricing.tcgMarket && !pricing.tcgLow) {
    document.getElementById('priceExplanation').textContent =
      'No TCGPlayer data found — enter price manually';
  }

  // TCGPlayer link
  if (pricing.url) {
    const urlWrap = document.getElementById('tcgUrlWrap');
    const urlLink = document.getElementById('tcgUrl');
    urlWrap.style.display = 'block';
    urlLink.href = pricing.url;
    urlLink.textContent = `View "${pricing.productName || fields.cardName.value}" on TCGPlayer →`;
  }
}

function applySmartPrice(smart) {
  fields.listingPrice.value = smart.suggestedPrice.toFixed(2);
  document.getElementById('priceExplanation').textContent =
    smart.explanation + (smart.priceRange ? ` (${smart.priceRange})` : '');
}

// ── Client-side price recalc when condition changes ───────────────────────────
function calculateClientSidePrice(pricing, cardData) {
  const medians = [pricing.foilMedian, pricing.tcgMedian, pricing.foilMarket, pricing.tcgMarket, pricing.tcgLow];
  const base = medians.find(v => v && v > 0);
  if (!base) return null;

  const discounts = {
    'Near Mint': 1.0,
    'Lightly Played': 0.80,
    'Moderately Played': 0.64,
    'Heavily Played': 0.40,
    'Damaged': 0.25,
  };
  const disc = discounts[cardData.condition] || 1.0;
  const price = Math.max(0.25, Math.round(base * disc * 0.95 * 100) / 100);

  return {
    suggestedPrice: price,
    explanation: `Recalculated for ${cardData.condition} condition`,
    priceRange: '',
  };
}

// ── Post listing ──────────────────────────────────────────────────────────────
async function handlePost() {
  const price = parseFloat(fields.listingPrice.value);
  if (!price || price <= 0) {
    showToast('Enter a valid listing price first', 'error');
    return;
  }

  const testMode = testModeToggle.checked;
  postBtn.disabled = true;
  postBtnLabel.textContent = testMode ? 'Generating listing...' : 'Posting to TCGPlayer...';

  const payload = {
    cardData: getFormData(),
    pricingData: currentPricingData || {},
    listingDetails: {
      price,
      quantity: parseInt(fields.quantity.value) || 1,
      notes: fields.notes.value,
    },
    testMode,
  };

  try {
    const resp = await fetch('/api/list', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = await resp.json();

    if (!resp.ok || !data.success) throw new Error(data.error || 'Post failed');

    if (testMode) {
      showToast(`✓ Test listing generated — ${data.listing.cardName} @ ${data.listing.price}`, 'success');
      console.log('Test listing:', data.listing);
    } else {
      showToast(`✓ Listed on TCGPlayer! ${fields.cardName.value}`, 'success');
    }

  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  } finally {
    postBtn.disabled = false;
    postBtnLabel.textContent = 'Post to TCGPlayer';
  }
}

// ── UI helpers ────────────────────────────────────────────────────────────────
function showSection(name) {
  cameraSection.classList.add('hidden');
  previewSection.classList.add('hidden');
  loadingSection.classList.add('hidden');
  resultsSection.classList.add('hidden');

  if (name === 'camera') {
    cameraSection.classList.remove('hidden');
  } else if (name === 'preview') {
    previewSection.classList.remove('hidden');
    cameraSection.classList.remove('hidden');
  } else if (name === 'loading') {
    previewSection.classList.remove('hidden');
    loadingSection.classList.remove('hidden');
  } else if (name === 'results') {
    previewSection.classList.remove('hidden');
    resultsSection.classList.remove('hidden');
    resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function resetToCamera() {
  fileInput.value = '';
  previewImg.src = '';
  currentCardData = null;
  currentPricingData = null;
  showSection('camera');
}

function updateTestModeUI() {
  const on = testModeToggle.checked;
  testModeNotice.style.display = on ? 'block' : 'none';
  postBtnLabel.textContent = on ? 'Generate Test Listing' : 'Post to TCGPlayer';
}

function handleConditionChange() {
  // Visual cue: update condition notes placeholder
  const condition = fields.condition.value;
  const hints = {
    'Near Mint': 'No visible damage',
    'Lightly Played': 'e.g. Minor whitening on edges',
    'Moderately Played': 'e.g. Visible edge wear, light scuffs',
    'Heavily Played': 'e.g. Heavy wear, creases, scuffs',
    'Damaged': 'e.g. Tears, heavy creases, writing on card',
  };
  fields.conditionNotes.placeholder = hints[condition] || '';
}

function setSelectValue(selectEl, value) {
  if (!value) return;
  const options = Array.from(selectEl.options);
  const match = options.find(o =>
    o.value.toLowerCase() === value.toLowerCase() ||
    o.text.toLowerCase() === value.toLowerCase()
  );
  if (match) selectEl.value = match.value;
}

function getFormData() {
  return {
    game:           fields.game.value,
    cardName:       fields.cardName.value,
    setName:        fields.setName.value,
    cardNumber:     fields.cardNumber.value,
    rarity:         fields.rarity.value,
    condition:      fields.condition.value,
    language:       fields.language.value,
    foil:           fields.foil.checked,
    reverseHolo:    fields.reverseHolo.checked,
    firstEdition:   fields.firstEdition.checked,
    shadowless:     fields.shadowless.checked,
    conditionNotes: fields.conditionNotes.value,
  };
}

let toastTimer = null;
function showToast(msg, type = '') {
  if (toastTimer) clearTimeout(toastTimer);
  toast.textContent = msg;
  toast.className = `toast ${type}`;
  toast.classList.remove('hidden');
  toastTimer = setTimeout(() => toast.classList.add('hidden'), 4000);
}

// ── Loading animation ─────────────────────────────────────────────────────────
function startLoadingAnimation() {
  loadingStep = 0;
  updateLoadingStep();
  loadingTimer = setInterval(() => {
    loadingStep = (loadingStep + 1) % LOADING_MESSAGES.length;
    updateLoadingStep();
  }, 1800);
}

function updateLoadingStep() {
  const [msg, sub] = LOADING_MESSAGES[loadingStep];
  loadingMsg.textContent = msg;
  loadingSteps.textContent = sub;
}

function stopLoadingAnimation() {
  if (loadingTimer) { clearInterval(loadingTimer); loadingTimer = null; }
}

// ── Init ──────────────────────────────────────────────────────────────────────
updateTestModeUI();
