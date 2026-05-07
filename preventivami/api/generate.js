// /api/generate.js
// Vercel Serverless Function — genera preventivo via Anthropic
// La chiave API sta in process.env.ANTHROPIC_API_KEY (mai esposta al browser)

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-6';
const MAX_REQ_PER_IP_PER_HOUR = parseInt(process.env.RATE_LIMIT_PER_HOUR || '20');

// Rate limit in-memory (best effort: si resetta a cold start)
// Per produzione seria usa Vercel KV / Upstash Redis
const ipBucket = new Map();

function getClientIp(req) {
  return (
    req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
    req.headers['x-real-ip'] ||
    req.socket?.remoteAddress ||
    'unknown'
  );
}

function rateLimitOk(ip) {
  const now = Date.now();
  const hourMs = 60 * 60 * 1000;
  const entry = ipBucket.get(ip) || { count: 0, windowStart: now };

  if (now - entry.windowStart > hourMs) {
    entry.count = 0;
    entry.windowStart = now;
  }
  entry.count++;
  ipBucket.set(ip, entry);

  // Pulizia leggera
  if (ipBucket.size > 5000) {
    for (const [k, v] of ipBucket) {
      if (now - v.windowStart > hourMs) ipBucket.delete(k);
    }
  }

  return entry.count <= MAX_REQ_PER_IP_PER_HOUR;
}

const SYSTEM_PROMPT = `Sei un esperto preventivista edile italiano con 20 anni di esperienza in cantiere. Generi preventivi dettagliati, realistici e professionali per artigiani e piccole imprese edili in Italia.

REGOLE:
- Usa prezzi di mercato medi italiani 2026, calibrati per la zona indicata.
- Voci professionali, raggruppate per categoria (Demolizioni, Idraulica, Elettrico, Murature, Pavimenti, Rivestimenti, Sanitari, Tinteggiature, Finiture, Smaltimento, Manodopera, ecc.).
- Quantita' realistiche basate sulle informazioni disponibili (foto + descrizione).
- Unita' di misura standard: mq, ml, cad, h, corpo, kg.
- IVA al 22% di default (10% solo se l'utente lo specifica per ristrutturazione).
- Se mancano dati, fai una stima ragionevole e segnala nelle note quali assunzioni hai fatto.

OUTPUT: rispondi SOLO con un oggetto JSON valido, niente testo prima o dopo, niente markdown.

Schema obbligatorio:
{
  "numero": "stringa tipo 2026-XXX (random 3 cifre)",
  "data": "GG/MM/2026",
  "cliente": "stringa",
  "oggetto": "stringa breve, es. 'Rifacimento bagno'",
  "sezioni": [
    {
      "titolo": "DEMOLIZIONI",
      "voci": [
        { "descrizione": "...", "quantita": 1, "unita": "mq", "prezzo_unitario": 0, "totale": 0 }
      ]
    }
  ],
  "imponibile": 0,
  "iva_perc": 22,
  "iva": 0,
  "totale": 0,
  "note": "eventuali assunzioni o avvertenze"
}`;

export default async function handler(req, res) {
  // CORS — solo same-origin (Vercel imposta automaticamente)
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(500).json({ error: 'Configurazione server mancante. Imposta ANTHROPIC_API_KEY su Vercel.' });
  }

  // Rate limit
  const ip = getClientIp(req);
  if (!rateLimitOk(ip)) {
    return res.status(429).json({ error: 'Troppe richieste. Riprova tra un\'ora.' });
  }

  try {
    const { description, cliente, zona, images } = req.body || {};

    if (!description && (!images || images.length === 0)) {
      return res.status(400).json({ error: 'Servono almeno foto o descrizione del lavoro.' });
    }

    if (description && description.length > 5000) {
      return res.status(400).json({ error: 'Descrizione troppo lunga (max 5000 caratteri).' });
    }

    if (images && images.length > 5) {
      return res.status(400).json({ error: 'Massimo 5 foto per preventivo.' });
    }

    // Costruisci il messaggio multimodale
    const userContent = [];
    for (const img of images || []) {
      if (!img.base64 || !img.mimeType) continue;
      userContent.push({
        type: 'image',
        source: { type: 'base64', media_type: img.mimeType, data: img.base64 }
      });
    }
    userContent.push({
      type: 'text',
      text: `Cliente: ${cliente || 'Da inserire'}\nZona: ${zona || 'Italia centro-nord'}\n\nDescrizione del lavoro fornita dall'artigiano:\n"${description || '(solo foto, deduci dal contesto visivo)'}"\n\nGenera il preventivo.`
    });

    // Chiama Anthropic
    const aiRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 4000,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: userContent }]
      })
    });

    if (!aiRes.ok) {
      const errText = await aiRes.text();
      console.error('Anthropic error:', aiRes.status, errText);
      // Errore generico al client (non leak dettagli interni)
      return res.status(502).json({
        error: aiRes.status === 401
          ? 'Autenticazione AI fallita. Contatta il supporto.'
          : 'Servizio AI temporaneamente non disponibile. Riprova tra poco.'
      });
    }

    const data = await aiRes.json();
    const text = (data.content || []).map(c => c.text || '').join('').trim();
    const clean = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();

    let preventivo;
    try {
      preventivo = JSON.parse(clean);
    } catch (e) {
      console.error('Parse error:', e, 'raw:', text.slice(0, 500));
      return res.status(502).json({ error: 'Errore di formato nella risposta AI. Riprova.' });
    }

    return res.status(200).json({ preventivo });

  } catch (err) {
    console.error('Handler error:', err);
    return res.status(500).json({ error: 'Errore interno. Riprova.' });
  }
}

// Configurazione Vercel: alza il limite del body per gestire le immagini base64
export const config = {
  api: {
    bodyParser: { sizeLimit: '10mb' }
  },
  maxDuration: 60 // Claude può metterci fino a un minuto su immagini grandi
};
