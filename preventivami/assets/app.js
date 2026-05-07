/* ============================================
   Preventivami — App logic (Vercel edition)
   Niente BYOK: la chiave sta lato server.
   ============================================ */

const QUOTA_KEY = 'preventivami_quota_v1';
const FREE_PER_DAY = 3;          // Limite gratuito visualizzato all'utente
const MAX_IMAGE_DIM = 1280;       // Compressione: lato max in pixel
const JPEG_QUALITY = 0.78;        // Compressione: qualità JPEG

let images = []; // {dataUrl, base64, mimeType, name}
let recognition = null;
let isRecording = false;

const $ = (id) => document.getElementById(id);

// --- Boot ---------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
  initDropzone();
  initVoice();
  $('generate').addEventListener('click', generate);
  refreshQuota();
});

// --- Quota lato client (UX, non sicurezza) ------------------------
function getQuotaState() {
  try {
    const raw = localStorage.getItem(QUOTA_KEY);
    if (!raw) return { count: 0, day: todayKey() };
    const s = JSON.parse(raw);
    if (s.day !== todayKey()) return { count: 0, day: todayKey() };
    return s;
  } catch { return { count: 0, day: todayKey() }; }
}

function setQuotaState(s) {
  localStorage.setItem(QUOTA_KEY, JSON.stringify(s));
}

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function refreshQuota() {
  const s = getQuotaState();
  const remaining = Math.max(0, FREE_PER_DAY - s.count);
  $('quota-badge').textContent = `${remaining}/${FREE_PER_DAY} preventivi gratis oggi`;
  if (remaining === 0) {
    $('quota-alert').innerHTML = `
      <div class="alert" style="border-color: var(--rust); background: #ffe5d9;">
        <strong>Hai usato i 3 preventivi gratuiti di oggi.</strong>
        Torna domani o passa al piano Pro per averli illimitati.
        <a href="/#prezzi" style="color: var(--rust); font-weight: 700; text-decoration: underline; margin-left: 6px;">Vai ai prezzi →</a>
      </div>`;
    $('generate').disabled = true;
    $('generate').style.opacity = '0.5';
  }
}

// --- Compressione immagini ----------------------------------------
async function compressImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (width > MAX_IMAGE_DIM || height > MAX_IMAGE_DIM) {
        const ratio = Math.min(MAX_IMAGE_DIM / width, MAX_IMAGE_DIM / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
      const base64 = dataUrl.split(',')[1];
      resolve({ dataUrl, base64, mimeType: 'image/jpeg', name: file.name });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Immagine non valida')); };
    img.src = url;
  });
}

// --- Dropzone -----------------------------------------------------
function initDropzone() {
  const dz = $('dropzone');
  const input = $('file-input');

  dz.addEventListener('click', () => input.click());
  input.addEventListener('change', (e) => handleFiles(e.target.files));

  ['dragenter', 'dragover'].forEach(ev =>
    dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('dragover'); })
  );
  ['dragleave', 'drop'].forEach(ev =>
    dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('dragover'); })
  );
  dz.addEventListener('drop', (e) => handleFiles(e.dataTransfer.files));
}

async function handleFiles(fileList) {
  const files = Array.from(fileList).filter(f => f.type.startsWith('image/'));
  for (const f of files) {
    if (images.length >= 5) { alert('Massimo 5 foto per preventivo.'); break; }
    if (f.size > 20 * 1024 * 1024) { alert(`${f.name} troppo grande (max 20MB)`); continue; }
    try {
      const compressed = await compressImage(f);
      images.push(compressed);
    } catch (err) {
      console.error('Errore compressione:', err);
      alert(`Non riesco a leggere ${f.name}`);
    }
  }
  renderThumbs();
}

function renderThumbs() {
  const tg = $('thumbs');
  tg.innerHTML = '';
  images.forEach((img, i) => {
    const div = document.createElement('div');
    div.className = 'thumb';
    div.innerHTML = `<img src="${img.dataUrl}" alt="" /><button type="button" aria-label="Rimuovi" data-i="${i}">×</button>`;
    div.querySelector('button').addEventListener('click', () => {
      images.splice(i, 1);
      renderThumbs();
    });
    tg.appendChild(div);
  });
}

// --- Voice (Web Speech API, italiano) -----------------------------
function initVoice() {
  const btn = $('voice-btn');
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    btn.style.display = 'none';
    return;
  }

  recognition = new SR();
  recognition.lang = 'it-IT';
  recognition.continuous = true;
  recognition.interimResults = true;

  let finalText = '';
  const ta = $('descrizione');

  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const t = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalText += t;
      else interim += t;
    }
    if (!ta.dataset.voiceBaseLen) ta.dataset.voiceBaseLen = ta.value.length;
    const base = ta.value.slice(0, parseInt(ta.dataset.voiceBaseLen));
    ta.value = (base + ' ' + finalText + interim).trim();
  };

  recognition.onend = () => {
    isRecording = false;
    btn.classList.remove('recording');
    $('voice-icon').textContent = '🎤';
    $('voice-label').textContent = 'Registra nota vocale';
    delete ta.dataset.voiceBaseLen;
    finalText = '';
  };

  recognition.onerror = (e) => {
    console.error('Voice error:', e);
    isRecording = false;
    btn.classList.remove('recording');
  };

  btn.addEventListener('click', () => {
    if (isRecording) {
      recognition.stop();
    } else {
      finalText = '';
      try {
        recognition.start();
        isRecording = true;
        btn.classList.add('recording');
        $('voice-icon').textContent = '⏹';
        $('voice-label').textContent = 'Ferma e usa testo';
      } catch (err) { console.error(err); }
    }
  });
}

// --- Generazione --------------------------------------------------
async function generate() {
  const desc = $('descrizione').value.trim();
  if (!desc && images.length === 0) {
    showError('Aggiungi almeno una descrizione del lavoro o una foto.');
    return;
  }

  // Quota check lato client
  const q = getQuotaState();
  if (q.count >= FREE_PER_DAY) {
    showError('Hai esaurito i preventivi gratuiti di oggi.');
    return;
  }

  setLoading(true);
  hideError();

  const cliente = $('cliente').value.trim();
  const zona = $('zona').value.trim();

  try {
    const res = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        description: desc,
        cliente,
        zona,
        images: images.map(({ base64, mimeType }) => ({ base64, mimeType }))
      })
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || `Errore ${res.status}`);
    }

    renderPreventivo(data.preventivo);

    // Aggiorna quota
    setQuotaState({ count: q.count + 1, day: todayKey() });
    refreshQuota();

  } catch (err) {
    console.error(err);
    showError(`Si è verificato un errore: ${err.message}`);
  } finally {
    setLoading(false);
  }
}

function setLoading(loading) {
  const btn = $('generate');
  const lbl = $('gen-label');
  btn.disabled = loading;
  if (loading) {
    lbl.innerHTML = '<span class="spinner" style="display: inline-block; vertical-align: middle; margin-right: 8px;"></span> Sto generando il preventivo…';
  } else {
    lbl.textContent = 'Genera preventivo →';
  }
}

function showError(msg) {
  $('error-box').innerHTML = `<div class="alert error" style="margin-top: 16px;"><strong>Ops</strong>${escapeHtml(msg)}</div>`;
}

function hideError() { $('error-box').innerHTML = ''; }

// --- Render preventivo --------------------------------------------
function renderPreventivo(p) {
  $('output-empty').hidden = true;
  const out = $('output-content');
  out.hidden = false;

  const fmt = (n) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(n || 0);

  let sectionsHtml = '';
  for (const sez of (p.sezioni || [])) {
    let rows = '';
    for (const v of (sez.voci || [])) {
      rows += `<tr>
        <td contenteditable="true">${escapeHtml(v.descrizione || '')}</td>
        <td contenteditable="true" style="width: 60px; text-align: right;">${v.quantita || 0}</td>
        <td contenteditable="true" style="width: 60px;">${escapeHtml(v.unita || '')}</td>
        <td contenteditable="true" style="width: 90px; text-align: right;">${fmt(v.prezzo_unitario)}</td>
        <td style="width: 100px; text-align: right; font-weight: 600;">${fmt(v.totale)}</td>
      </tr>`;
    }
    sectionsHtml += `
      <div class="preventivo-section">
        <h4>${escapeHtml(sez.titolo || 'Sezione')}</h4>
        <table class="preventivo-table">
          <thead><tr><th>Descrizione</th><th>Q.tà</th><th>U.M.</th><th>€/u.</th><th>Totale</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  out.innerHTML = `
    <div class="preventivo">
      <div class="preventivo-head">
        <h3 contenteditable="true">${escapeHtml(p.oggetto || 'Preventivo')}</h3>
        <div class="meta">
          <span contenteditable="true">N° ${escapeHtml(p.numero || '—')}</span> ·
          <span contenteditable="true">${escapeHtml(p.data || '—')}</span> ·
          <span contenteditable="true">${escapeHtml(p.cliente || '—')}</span>
        </div>
      </div>
      ${sectionsHtml}
      <div class="preventivo-totals">
        <div class="preventivo-totals-row"><span>Imponibile</span><span>${fmt(p.imponibile)}</span></div>
        <div class="preventivo-totals-row"><span>IVA ${p.iva_perc || 22}%</span><span>${fmt(p.iva)}</span></div>
        <div class="preventivo-totals-row grand"><span>TOTALE</span><span>${fmt(p.totale)}</span></div>
      </div>
      ${p.note ? `<div style="margin-top: 24px; padding: 16px; background: var(--paper-warm); border-left: 3px solid var(--rust); font-size: 14px; color: var(--ink-soft);"><strong>Note:</strong> ${escapeHtml(p.note)}</div>` : ''}
    </div>
    <div class="app-actions">
      <button class="btn btn-primary" onclick="window.print()">Esporta in PDF</button>
      <button class="btn btn-outline" id="copy-btn">Copia testo</button>
      <button class="btn btn-outline" id="reset-btn">Nuovo preventivo</button>
    </div>
  `;

  $('copy-btn').addEventListener('click', copyText);
  $('reset-btn').addEventListener('click', () => {
    if (confirm('Cancellare e ricominciare?')) location.reload();
  });

  if (window.innerWidth < 1024) {
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function escapeHtml(s) {
  const div = document.createElement('div');
  div.textContent = String(s ?? '');
  return div.innerHTML;
}

function copyText() {
  const txt = $('output-content').innerText;
  navigator.clipboard.writeText(txt).then(() => {
    const btn = $('copy-btn');
    const original = btn.textContent;
    btn.textContent = '✓ Copiato';
    setTimeout(() => { btn.textContent = original; }, 1500);
  });
}
