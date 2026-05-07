# Preventivami — Guida deploy Vercel & monetizzazione

> Sito completo per generare preventivi edili da foto + voce. Hostato su Vercel (gratis), dominio custom, AI con chiave nascosta server-side. Goal: 11 paganti × €29 = €319/mese.

---

## 1. Deploy in 15 minuti

### Step 1 — Carica il codice su GitHub
1. Crea un nuovo repo pubblico chiamato `preventivami` su github.com.
2. Carica TUTTI i file di questa cartella nella radice del repo (la struttura è già giusta).
3. **NON committare mai `.env.local`** — il `.gitignore` lo blocca già.

### Step 2 — Ottieni la chiave API Anthropic
1. Vai su [console.anthropic.com](https://console.anthropic.com), crea un account.
2. Aggiungi €5-10 di credito (Settings → Billing). Bastano per centinaia di preventivi.
3. Vai in **API Keys** → **Create Key**, dalle un nome (es. "preventivami-prod"), copia la chiave.

### Step 3 — Deploy su Vercel
1. Vai su [vercel.com](https://vercel.com), accedi con GitHub.
2. **Add New → Project** → seleziona il repo `preventivami`.
3. Framework Preset: **Other** (Vercel rileva da solo).
4. **Environment Variables** → aggiungi:
   - `ANTHROPIC_API_KEY` = la chiave `sk-ant-...` del passo 2
5. Click **Deploy**. In ~30 secondi è online su `<nome>.vercel.app`.

### Step 4 — Compra il dominio (~€10/anno)
- **preventivami.it** (il primo prodotto) — verifica su [register.it](https://register.it), [Aruba](https://aruba.it), [Cloudflare Domains](https://dash.cloudflare.com).
- Alternative se occupato: `.com`, `.app`, `.pro`, `.studio`.

### Step 5 — Collega il dominio
Sul dashboard Vercel del progetto:
1. **Settings → Domains** → aggiungi `preventivami.it` e `www.preventivami.it`.
2. Vercel ti mostra i record DNS da impostare sul tuo registrar. In genere:
   ```
   Type    Name    Value
   A       @       76.76.21.21
   CNAME   www     cname.vercel-dns.com
   ```
3. Imposta i record dal pannello del registrar. DNS attivo in 5-30 minuti.
4. Vercel emette HTTPS automatico (Let's Encrypt). Zero configurazione.

### Step 6 — Test finale
Apri il dominio, vai su `/app.html`, prova a generare un preventivo. Se funziona, sei live.

---

## 2. Costi e modello economico

### Cosa paghi tu
| Voce | Costo | Note |
|------|-------|------|
| Hosting Vercel | **€0** | Free tier abbondante: 100 GB bandwidth, 100k requests/mese |
| Dominio `.it` | ~€10/anno | Una tantum annuale |
| Chiamate AI (Anthropic) | ~€0,02-0,05/preventivo | Con `claude-sonnet-4-6` + 3 foto |
| Email su dominio | €0 | Cloudflare Email Routing (forward gratuito) |

### Calcolo break-even

Con 11 paganti a €29/mese (target €319/mese):
- **Ricavi**: €319/mese
- **Costi AI** (assumendo 30 preventivi/mese per pagante, sonnet): 11 × 30 × €0,03 = ~€10/mese
- **Margine lordo**: ~€309/mese (97%)

Per ridurre costi del 10x, in `.env.local` o su Vercel: imposta `ANTHROPIC_MODEL=claude-haiku-4-5-20251001`. Qualità inferiore ma per molti casi accettabile.

### Protezione anti-abuse

Il codice ha già:
1. **Rate limit per IP** server-side: 20 richieste/ora (configurabile via env `RATE_LIMIT_PER_HOUR`)
2. **Quota lato client**: 3 preventivi gratuiti/giorno per visitatore (localStorage — bypassabile, ma barriera psicologica)
3. **Validazione input**: max 5 foto, max 5000 char descrizione, body limit 10 MB
4. **Compressione immagini lato client**: a 1280px max, jpeg 78% qualità → ~80% in meno di byte e costi token AI

⚠️ Quando hai i primi 5-10 paganti, aggiungi un sistema vero (Stripe + auth + Vercel KV per quote). Senza questo, qualcuno paziente potrebbe abusare la chiave gratis. La soglia attuale (~20 chiamate/ora/IP) costa max €1/giorno per abuser, quindi dormi tranquillo all'inizio.

---

## 3. Personalizza prima di lanciare

In ordine di priorità:

1. **Apri `privacy.html` e `termini.html`** e cambia ogni `[Da inserire]` (P.IVA, sede, città del foro). Fai validare i testi da un legale prima di andare live in produzione vera.
2. **Crea l'email** `ciao@preventivami.it` con [Cloudflare Email Routing](https://developers.cloudflare.com/email-routing/) (gratis se il DNS è su Cloudflare) → forward al tuo Gmail.
3. **Modifica il prompt AI** in `api/generate.js` (cerca `SYSTEM_PROMPT`) per affinare lo stile dei preventivi al tuo settore preferito.
4. **Sostituisci il logo** in `assets/logo.svg` se vuoi qualcosa di diverso.
5. **Verifica che il prezzo €29 funzioni** sul tuo target — testa con 5 artigiani che conosci.

---

## 4. Sviluppo locale (opzionale)

Se vuoi modificare e provare in locale prima di pushare:

```bash
npm install -g vercel
vercel login
vercel link  # collega cartella al progetto Vercel

# Crea .env.local con ANTHROPIC_API_KEY=sk-ant-...
cp .env.example .env.local
# modifica .env.local

vercel dev  # parte su http://localhost:3000
```

Tutti i push sul branch `main` triggherano un deploy automatico in produzione.

---

## 5. Roadmap per arrivare a €300/mese

**Realtà cruda**: il sito è il 30% del lavoro. Il 70% è la distribuzione. Senza budget, devi guadagnare l'attenzione invece di comprarla.

### Fase 1 — Validazione (settimana 1-2, target: 5 utenti free)
- Pubblica il sito.
- Posta in 3 gruppi Facebook di artigiani italiani: "Ho fatto un tool che mi fa i preventivi in un minuto, lo regalo ai primi 20 artigiani in cambio di feedback".
- Cerca 10 idraulici/elettricisti/muratori vicino a te su Google Maps. WhatsApp diretto: "Ciao, ho fatto questo, te lo offro gratis se mi dici se è utile".
- **Obiettivo**: capire se davvero risolve un dolore. Se nessuno lo usa, hai sbagliato qualcosa — chiedi loro perché.

### Fase 2 — Primi paganti (settimana 3-6, target: 3 paganti = €87/mese)
- **Aggiungi Stripe**: in 1 ora con [Stripe Payment Links](https://stripe.com/payments/payment-links). Per la beta non serve sistema completo: link + email manuale dell'accesso.
- Sui 5-10 utenti free entusiasti: "Tra 7 giorni diventa €29/mese, vuoi continuare?". Almeno 1-2 dicono sì.
- Scrivi 3 articoli SEO in Markdown (`/blog/come-fare-preventivo-bagno`, `/blog/quanto-costa-rifare-bagno-2026`, `/blog/preventivo-impianto-elettrico-casa`) — query con volumi reali. Anche 1 articolo che ranka può portare 50 visite/mese.
- Pubblica 2 video TikTok/Reels: "Guarda come faccio il preventivo del bagno in 60 secondi". Gli artigiani guardano TikTok la sera dopo il cantiere.

### Fase 3 — Crescita (settimana 7-12, target: €300/mese)
- 11 paganti × €29 = €319.
- Canali da provare in parallelo (uno alla volta, 2 settimane di test ciascuno):
  - **SEO long-tail**: 5-10 articoli su query specifiche ("preventivo idraulico bagno milano", "quanto costa muratore al giorno"). Lento ma compone.
  - **Partnership**: contatta 3 fornitori di materiali edili. Offri sconto per i loro clienti, in cambio di newsletter / volantino con QR code.
  - **Cold outreach LinkedIn**: cerca "titolare ditta edile <città>", manda 30 messaggi/settimana con un Loom di 90s che mostra l'output sul LORO genere di lavoro.
  - **Referral**: dai 1 mese gratis a chi porta un nuovo pagante.

### Quello che NON funziona (evita)
- Google Ads su query generiche tipo "software preventivi" → CPC altissimo, ti rovini.
- Aspettare che la gente "scopra" il sito da sola → non succede.
- Fare 30 feature in più prima di vendere → il prodotto base basta. Vendi quello.

---

## 6. Quando hai i primi paganti — evoluzione tecnica

| Quando | Cosa aggiungere | Strumento |
|--------|----------------|-----------|
| 1° pagante | Pagamenti | Stripe Payment Link (~1h di setup) |
| 3+ paganti | Account utenti | [Clerk](https://clerk.com) free tier o [Supabase Auth](https://supabase.com) |
| 5+ paganti | Quote persistenti | [Vercel KV](https://vercel.com/storage/kv) o [Upstash Redis](https://upstash.com) free tier |
| 10+ paganti | Database preventivi | Supabase Postgres free tier |
| 20+ paganti | Customer support | Crisp.chat free tier o solo email |
| 30+ paganti | Fatturazione elettronica IT | [Fatture in Cloud API](https://fattureincloud.it) |
| 50+ paganti | Analytics avanzate | [Plausible](https://plausible.io) o [PostHog](https://posthog.com) |

---

## 7. Struttura del progetto

```
preventivami/
├── api/
│   └── generate.js        Serverless function: chiama Anthropic
├── assets/
│   ├── style.css          Design system (~750 righe, responsive)
│   ├── app.js             Logica del tool, compressione img
│   ├── logo.svg           Logo principale
│   ├── favicon.svg        Icona browser
│   └── og-image.svg       Immagine condivisione social
├── index.html             Landing principale (SEO ottimizzata)
├── app.html               Tool di generazione preventivo
├── privacy.html           Informativa GDPR
├── termini.html           Termini di servizio
├── 404.html               Pagina errore custom
├── robots.txt             Direttive crawler
├── sitemap.xml            Mappa per Google
├── vercel.json            Config Vercel (cache, headers)
├── package.json           Project metadata
├── .env.example           Template variabili ambiente
├── .gitignore             Esclusioni Git
└── README.md              Questo file
```

---

## 8. Una promessa onesta

Questo sito è ben fatto, ma il sito non è il business. Il business è: trovare 11 artigiani che lo usano e pagano. È un lavoro di vendita e ascolto, non di codice.

Quando avrai i primi 3 paganti tutto cambia: capirai cosa chiedono davvero, vedrai dove fa schifo, saprai dove investire. Quel feedback vale più di 50 feature aggiuntive prima del lancio.

Buon lancio. 🛠
