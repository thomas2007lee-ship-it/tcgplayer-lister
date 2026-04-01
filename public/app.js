/* ── TCGPlayer Lister — Frontend Logic ────────────────────────────────────── */

const LOADING_MESSAGES = [
  ['Analyzing photo...', ''],
  ['Identifying cards...', 'Looking at set symbols, card names, numbers...'],
  ['Checking rarity...', 'Inspecting holo patterns and set indicators...'],
  ['Looking up prices...', 'Searching TCGPlayer database...'],
  ['Almost done...', 'Calculating best prices...'],
];

let identifiedCards = [];  // [{card, pricing, smartPrice}, ...]
let editingIdx = -1;
let loadingStep = 0;
let loadingTimer = null;

// ── DOM refs ──────────────────────────────────────────────────────────────────
const fileInput      = document.getElementById('fileInput');
const previewSection = document.getElementById('previewSection');
const cameraSection  = document.getElementById('cameraSection');
const loadingSection = document.getElementById('loadingSection');
const resultsSection = document.getElementById('resultsSection');
const previewImg     = document.getElementById('previewImg');
const loadingMsg     = document.getElementById('loadingMsg');
const loadingSteps   = document.getElementById('loadingSteps');
const retakeBtn      = document.getElementById('retakeBtn');
const testModeToggle = document.getElementById('testMode');
const testModeNotice = document.getElementById('testModeNotice');
const postBtn        = document.getElementById('postBtn');
const postBtnLabel   = document.getElementById('postBtnLabel');
const toast          = document.getElementById('toast');
const editPanel      = document.getElementById('editPanel');
const cardListEl     = document.getElementById('cardList');

// Edit panel field refs
const ef = {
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
  conditionNotes: document.getElementById('fieldConditionNotes'),
  price:          document.getElementById('fieldEditPrice'),
};

// ── Event listeners ───────────────────────────────────────────────────────────
fileInput.addEventListener('change', handleFileSelected);
retakeBtn.addEventListener('click', resetToCamera);
postBtn.addEventListener('click', handlePost);
testModeToggle.addEventListener('change', updateTestModeUI);
document.getElementById('closeEditBtn').addEventListener('click', closeEdit);
document.getElementById('saveEditBtn').addEventListener('click', saveEdit);
cardListEl.addEventListener('change', (e) => {
  if (e.target.classList.contains('card-cb')) updatePostButton();
});

// ── File selection ────────────────────────────────────────────────────────────
function handleFileSelected(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    previewImg.src = ev.target.result;
    showSection('preview');
    analyzePhoto(file);
  };
  reader.readAsDataURL(file);
}

// ── Analyze photo ─────────────────────────────────────────────────────────────
async function analyzePhoto(file) {
  showSection('loading');
  startLoadingAnimation();

  const formData = new FormData();
  formData.append('card', file);

  try {
    const resp = await fetch('/api/analyze', { method: 'POST', body: formData });
    const data = await resp.json();
    stopLoadingAnimation();

    if (!resp.ok || !data.success) throw new Error(data.error || 'Analysis failed');

    identifiedCards = data.cards;
    renderCardList();
    showSection('results');

  } catch (err) {
    stopLoadingAnimation();
    showSection('preview');
    showToast('Error: ' + err.message, 'error');
  }
}

// ── Render the review checklist ───────────────────────────────────────────────
function renderCardList() {
  const n = identifiedCards.length;
  document.getElementById('reviewTitle').textContent = `${n} Card${n !== 1 ? 's' : ''} Found`;

  const total = identifiedCards.reduce((sum, { smartPrice }) =>
    sum + (smartPrice?.suggestedPrice || 0), 0);
  document.getElementById('totalValue').textContent =
    total > 0 ? `Total: $${total.toFixed(2)}` : '';

  cardListEl.innerHTML = identifiedCards.map(({ card, smartPrice }, idx) => {
    const price = smartPrice?.suggestedPrice?.toFixed(2) || '';
    const flags = [
      card.foil && 'Foil',
      card.reverseHolo && 'Rev.Holo',
      card.firstEdition && '1st Ed.',
    ].filter(Boolean).join(' · ');
    const metaParts = [card.setName, card.cardNumber, flags].filter(Boolean);
    const meta = metaParts.join(' · ');

    return `<div class="card-row" id="card-row-${idx}">
      <label class="card-row-check">
        <input type="checkbox" class="card-cb" id="cb-${idx}" checked />
      </label>
      <div class="card-row-info">
        <div class="card-row-name">${escHtml(card.cardName || 'Unknown')}</div>
        ${meta ? `<div class="card-row-meta">${escHtml(meta)}</div>` : ''}
      </div>
      <span class="card-cond ${condClass(card.condition)}">${condAbbrev(card.condition)}</span>
      <div class="card-row-price">${price ? '$' + price : '—'}</div>
      <button class="btn-edit-card" onclick="openEdit(${idx})" title="Edit card">✏️</button>
    </div>`;
  }).join('');

  updatePostButton();
}

function condAbbrev(c) {
  return ({
    'Near Mint': 'NM', 'Lightly Played': 'LP', 'Moderately Played': 'MP',
    'Heavily Played': 'HP', 'Damaged': 'D',
  })[c] || c || 'NM';
}

function condClass(c) {
  return ({
    'Near Mint': 'cond-nm', 'Lightly Played': 'cond-lp', 'Moderately Played': 'cond-mp',
    'Heavily Played': 'cond-hp', 'Damaged': 'cond-d',
  })[c] || 'cond-nm';
}

function escHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function updatePostButton() {
  const checkboxes = document.querySelectorAll('.card-cb');
  const checkedIdxs = Array.from(checkboxes)
    .map((cb, i) => cb.checked ? i : -1)
    .filter(i => i >= 0);
  const total = checkedIdxs.reduce((sum, i) =>
    sum + (identifiedCards[i]?.smartPrice?.suggestedPrice || 0), 0);

  if (checkedIdxs.length === 0) {
    postBtnLabel.textContent = 'List All Selected';
  } else {
    postBtnLabel.textContent = `List ${checkedIdxs.length} Selected${total > 0 ? '  ·  $' + total.toFixed(2) : ''}`;
  }
}

// ── Edit panel ────────────────────────────────────────────────────────────────
function openEdit(idx) {
  editingIdx = idx;
  const { card, smartPrice } = identifiedCards[idx];

  setSelectValue(ef.game, card.game);
  ef.cardName.value       = card.cardName || '';
  ef.setName.value        = card.setName || '';
  ef.cardNumber.value     = card.cardNumber || '';
  setSelectValue(ef.rarity, card.rarity);
  setSelectValue(ef.condition, card.condition);
  setSelectValue(ef.language, card.language || 'English');
  ef.foil.checked         = Boolean(card.foil);
  ef.reverseHolo.checked  = Boolean(card.reverseHolo);
  ef.firstEdition.checked = Boolean(card.firstEdition);
  ef.conditionNotes.value = card.conditionNotes || '';
  ef.price.value          = smartPrice?.suggestedPrice?.toFixed(2) || '';

  editPanel.classList.remove('hidden');
  editPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function closeEdit() {
  editPanel.classList.add('hidden');
  editingIdx = -1;
}

function saveEdit() {
  if (editingIdx < 0) return;
  const entry = identifiedCards[editingIdx];

  entry.card = {
    ...entry.card,
    game:           ef.game.value,
    cardName:       ef.cardName.value,
    setName:        ef.setName.value,
    cardNumber:     ef.cardNumber.value,
    rarity:         ef.rarity.value,
    condition:      ef.condition.value,
    language:       ef.language.value,
    foil:           ef.foil.checked,
    reverseHolo:    ef.reverseHolo.checked,
    firstEdition:   ef.firstEdition.checked,
    conditionNotes: ef.conditionNotes.value,
  };

  const newPrice = parseFloat(ef.price.value);
  if (newPrice > 0) {
    entry.smartPrice = { ...(entry.smartPrice || {}), suggestedPrice: newPrice, explanation: 'Manually set' };
  }

  closeEdit();
  renderCardList();
  showToast('Card updated', 'success');
}

// ── Post selected cards ───────────────────────────────────────────────────────
async function handlePost() {
  const checkboxes = document.querySelectorAll('.card-cb');
  const selected = Array.from(checkboxes)
    .map((cb, i) => cb.checked ? i : -1)
    .filter(i => i >= 0);

  if (selected.length === 0) {
    showToast('Check at least one card to list', 'error');
    return;
  }

  const testMode = testModeToggle.checked;
  postBtn.disabled = true;
  postBtnLabel.textContent = testMode ? 'Generating...' : `Listing ${selected.length}...`;

  let successCount = 0;
  let errorCount = 0;

  for (const idx of selected) {
    const { card, pricing, smartPrice } = identifiedCards[idx];
    const price = smartPrice?.suggestedPrice;

    if (!price || price <= 0) { errorCount++; continue; }

    try {
      const resp = await fetch('/api/list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cardData: card,
          pricingData: pricing || {},
          listingDetails: { price, quantity: 1 },
          testMode,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) throw new Error(data.error || 'Post failed');

      successCount++;
      const row = document.getElementById(`card-row-${idx}`);
      if (row) row.classList.add('row-listed');
      const cb = document.getElementById(`cb-${idx}`);
      if (cb) { cb.checked = false; cb.disabled = true; }

    } catch (err) {
      errorCount++;
      console.error(`Card ${idx} listing error:`, err.message);
    }
  }

  postBtn.disabled = false;
  updatePostButton();

  const suffix = errorCount > 0 ? ` (${errorCount} failed)` : '';
  const msg = testMode
    ? `${successCount} test listing${successCount !== 1 ? 's' : ''} generated${suffix}`
    : `${successCount} card${successCount !== 1 ? 's' : ''} listed!${suffix}`;
  showToast(msg, successCount > 0 ? 'success' : 'error');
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
  identifiedCards = [];
  editingIdx = -1;
  editPanel.classList.add('hidden');
  cardListEl.innerHTML = '';
  showSection('camera');
}

function updateTestModeUI() {
  testModeNotice.style.display = testModeToggle.checked ? 'block' : 'none';
}

function setSelectValue(el, value) {
  if (!value) return;
  const match = Array.from(el.options).find(o =>
    o.value.toLowerCase() === value.toLowerCase() ||
    o.text.toLowerCase() === value.toLowerCase()
  );
  if (match) el.value = match.value;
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
