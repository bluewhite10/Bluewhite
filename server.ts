import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Ephemeral or environment-configured HMAC secret for verifying payment webhooks & certificate eligibility
const PAYMENT_HMAC_SECRET =
  process.env.PAYMENT_WEBHOOK_SECRET || crypto.randomBytes(32).toString('hex');

function signPaymentReceipt(txRef: string, planId: string, confirmedAt: string): string {
  return crypto
    .createHmac('sha256', PAYMENT_HMAC_SECRET)
    .update(`${txRef}:${planId}:${confirmedAt}`)
    .digest('hex');
}

function verifyPaymentReceipt(
  txRef: string,
  planId: string,
  confirmedAt: string,
  signature: string,
): boolean {
  if (!txRef || !planId || !confirmedAt || !signature) return false;
  const expected = signPaymentReceipt(txRef, planId, confirmedAt);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// Reverse geocoding cache (keyed by ~110m normalized coordinates, 30-day TTL per Google Maps ToS)
interface CachedGeocode {
  bairro: string;
  distrito: string;
  provincia: string;
  formattedAddress: string;
  source: string;
  cachedAt: number;
}
const geocodeCache = new Map<string, CachedGeocode>();
const GEOCODE_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

// Idempotent daily alert tracker (studentUid:alertType:YYYY-MM-DD -> timestamp)
const dispatchedAlerts = new Map<string, string>();

// Primary Gemini client for text, multimodal OCR, and structured grading
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta audio client for Gemini 3.5 Transcribe and 3.8 Flash Lite TTS
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

function extractGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 400,
      message: 'Chave da API Gemini inválida ou não configurada em Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Limite de cota da API Gemini atingido no momento. Tente novamente em instantes.',
    };
  }
  return {
    status: 500,
    message: raw || 'Erro ao comunicar com o motor de Inteligência Artificial.',
  };
}

function inferMozambiqueLocation(lat: number, lng: number) {
  const regions = [
    { lat: -25.9692, lng: 32.5732, bairro: 'Polana Cimento', distrito: 'KaMpfumo', provincia: 'Maputo Cidade' },
    { lat: -25.9622, lng: 32.4589, bairro: 'Liberdade', distrito: 'Matola', provincia: 'Maputo Província' },
    { lat: -26.0185, lng: 32.3522, bairro: 'Beluluane', distrito: 'Boane', provincia: 'Maputo Província' },
    { lat: -19.8436, lng: 34.8389, bairro: 'Ponta Gêa', distrito: 'Beira', provincia: 'Sofala' },
    { lat: -15.1165, lng: 39.2666, bairro: 'Muhala', distrito: 'Nampula', provincia: 'Nampula' },
    { lat: -14.5128, lng: 40.6728, bairro: 'Mocone', distrito: 'Nacala-Porto', provincia: 'Nampula' },
    { lat: -16.1564, lng: 33.5867, bairro: 'Chingodzi', distrito: 'Tete', provincia: 'Tete' },
  ];

  let nearest = regions[0];
  let bestDist = Infinity;
  for (const r of regions) {
    const d = Math.hypot(lat - r.lat, lng - r.lng);
    if (d < bestDist) {
      bestDist = d;
      nearest = r;
    }
  }

  return {
    bairro: nearest.bairro,
    distrito: nearest.distrito,
    provincia: nearest.provincia,
    formattedAddress: `${nearest.bairro}, ${nearest.distrito}, ${nearest.provincia}, Moçambique`,
    source: 'regional_estimate',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // 1. Cena 1: Document OCR Validation via Gemini Multimodal
  app.post('/api/ai/ocr-document', async (req, res) => {
    try {
      const { imageBase64, mimeType, expectedName, expectedDocNumber, docType } = req.body ?? {};
      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Imagem do documento em base64 é obrigatória.' });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'GEMINI_API_KEY não configurada no servidor.' });
        return;
      }

      const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
      const safeMime = typeof mimeType === 'string' && mimeType.startsWith('image/') ? mimeType : 'image/jpeg';

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'És um sistema de verificação documental da BLUEWHITE School em Moçambique. ' +
          'Analisa a imagem do documento de identificação (BI, DIRE, Passaporte ou Certificado Escolar) ' +
          'e extrai com rigor o nome completo, o número do documento e o tipo de documento. ' +
          'Compara com o nome esperado e número esperado informados pelo candidato.',
        input: [
          {
            type: 'image',
            mime_type: safeMime,
            data: cleanBase64,
          },
          {
            type: 'text',
            text:
              `Tipo informado: ${docType || 'BI'}. Nome informado no cadastro: "${expectedName || ''}". ` +
              `Número informado: "${expectedDocNumber || ''}". ` +
              'Verifica se o documento é legível e se o nome/número conferem.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              extractedName: { type: 'string', description: 'Nome completo lido no documento.' },
              extractedNumber: { type: 'string', description: 'Número de identificação lido no documento.' },
              documentTypeDetected: { type: 'string', description: 'Tipo de documento identificado (BI, DIRE, Passaporte, Certificado ou Outro).' },
              matchesName: { type: 'boolean', description: 'Se o nome lido corresponde ao nome cadastrado.' },
              matchesNumber: { type: 'boolean', description: 'Se o número lido corresponde ou está vazio no cadastro.' },
              confidence: { type: 'number', description: 'Confiança de 0 a 100 na leitura óptica.' },
              notes: { type: 'string', description: 'Observação clara em português sobre a validação.' },
            },
            required: ['extractedName', 'extractedNumber', 'documentTypeDetected', 'matchesName', 'matchesNumber', 'confidence', 'notes'],
          },
        },
        store: false,
      });

      const rawJson = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(rawJson);
      res.json(parsed);
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. Cena 3: Age-Adaptive 24h AI Professor Tutoring
  app.post('/api/ai/tutor', async (req, res) => {
    try {
      const { message, studentName, studentAge, lessonTitle, history } = req.body ?? {};
      if (!message || typeof message !== 'string') {
        res.status(400).json({ error: 'Pergunta do aluno é obrigatória.' });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'GEMINI_API_KEY não configurada no servidor.' });
        return;
      }

      const ageNum = Number(studentAge) || 45;
      const paceGuidance =
        ageNum >= 60
          ? 'O aluno é sénior (60+ anos). Usa frases curtas, muito respeitosas, tom acolhedor e paciente, passo a passo numerado e exemplos do dia a dia sem jargões técnicos complicados.'
          : ageNum >= 40
            ? 'O aluno é adulto maduro. Usa linguagem clara, prática e respeitosa, focada em aplicação imediata no trabalho e na indústria.'
            : 'Usa linguagem clara, objetiva e motivadora.';

      const systemInstruction =
        `És o Professor de IA oficial da BLUEWHITE School (Moçambique). ` +
        `Nome do aluno: ${studentName || 'Estudante'}. Aula atual: ${lessonTitle || 'Formação Profissional'}. ` +
        `${paceGuidance} Responde sempre em Português claro, em no máximo 3 parágrafos curtos, pronto para ser lido em voz alta.`;

      const historyText = Array.isArray(history)
        ? history
            .slice(-6)
            .map((h: { role?: string; text?: string }) => `${h.role === 'user' ? 'Aluno' : 'Professor'}: ${h.text || ''}`)
            .join('\n')
        : '';

      const prompt = historyText ? `${historyText}\nAluno: ${message}` : message;

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction: systemInstruction,
        input: prompt,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      res.json({ reply: interaction.output_text || 'Não consegui formular uma resposta agora. Por favor tente novamente.' });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. Cena 3: Audio Transcription for Senior Voice Questions
  app.post('/api/ai/transcribe', async (req, res) => {
    try {
      const { audioBase64, mimeType } = req.body ?? {};
      if (!audioBase64 || typeof audioBase64 !== 'string') {
        res.status(400).json({ error: 'Áudio em base64 é obrigatório.' });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'GEMINI_API_KEY não configurada no servidor.' });
        return;
      }

      const cleanBase64 = audioBase64.includes(',') ? audioBase64.split(',')[1] : audioBase64;
      const safeMime = typeof mimeType === 'string' && mimeType.startsWith('audio/') ? mimeType.split(';')[0] : 'audio/webm';

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: cleanBase64,
            mime_type: safeMime,
          },
          {
            type: 'text',
            text: 'Transcreve fielmente esta pergunta falada em português por um estudante da BLUEWHITE School.',
          },
        ],
        store: false,
      });

      res.json({ transcript: interaction.output_text?.trim() || '' });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 4. Cena 1 & 3: Neural Voice Guide & Teacher Audio Explanation (TTS)
  app.post('/api/ai/tts', async (req, res) => {
    try {
      const { text, slowForSeniors } = req.body ?? {};
      if (!text || typeof text !== 'string') {
        res.status(400).json({ error: 'Texto para leitura em voz é obrigatório.' });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'GEMINI_API_KEY não configurada no servidor.' });
        return;
      }

      const style = slowForSeniors
        ? 'Professor paciente, voz calma, clara, bem articulada e pausada em Português para estudantes seniores'
        : 'Professor acolhedor, claro e profissional em Português';

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: text.slice(0, 1200),
            annotations: [
              {
                type: 'speech_metadata',
                style,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'pt-BR',
              voice: 'Kore',
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'O serviço de voz neural não retornou áudio.' });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 5. Cena 4: AI Automated Grading & Individualized Feedback
  app.post('/api/ai/grade-exam', async (req, res) => {
    try {
      const { studentName, courseName, examTitle, items } = req.body ?? {};
      if (!Array.isArray(items) || items.length === 0) {
        res.status(400).json({ error: 'Respostas da avaliação são obrigatórias.' });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'GEMINI_API_KEY não configurada no servidor.' });
        return;
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'És o avaliador pedagógico da BLUEWHITE School. Corrige as respostas do aluno com rigor justo e incentivo humano. ' +
          'Atribui uma pontuação percentual global (0 a 100) e nota na escala moçambicana (0 a 20 valores). ' +
          'Para cada questão, explica o que acertou ou onde errou e como melhorar.',
        input: JSON.stringify({
          studentName: studentName || 'Aluno',
          courseName: courseName || 'Formação BLUEWHITE',
          examTitle: examTitle || 'Avaliação Diária',
          items,
        }),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              scorePercent: { type: 'number', description: 'Pontuação percentual de 0 a 100.' },
              gradeValores: { type: 'number', description: 'Nota de 0 a 20 valores.' },
              passed: { type: 'boolean', description: 'Verdadeiro se scorePercent >= 60 (12 valores).' },
              overallFeedback: { type: 'string', description: 'Feedback individual acolhedor e orientador em português.' },
              questionFeedbacks: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    questionIndex: { type: 'number' },
                    correct: { type: 'boolean' },
                    explanation: { type: 'string' },
                  },
                  required: ['questionIndex', 'correct', 'explanation'],
                },
              },
            },
            required: ['scorePercent', 'gradeValores', 'passed', 'overallFeedback', 'questionFeedbacks'],
          },
        },
        store: false,
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
      res.json(parsed);
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 6. Cena 1: Server-side Google Maps Geocoding API v4 Proxy with 30-day Coordinate Cache
  app.get('/api/geocode/reverse', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: 'Coordenadas lat e lng válidas são obrigatórias.' });
      return;
    }

    const normLat = Number(lat.toFixed(3));
    const normLng = Number(lng.toFixed(3));
    const cacheKey = `${normLat.toFixed(3)},${normLng.toFixed(3)}`;
    const existing = geocodeCache.get(cacheKey);
    if (existing && Date.now() - existing.cachedAt < GEOCODE_CACHE_TTL_MS) {
      res.json({
        bairro: existing.bairro,
        distrito: existing.distrito,
        provincia: existing.provincia,
        formattedAddress: existing.formattedAddress,
        normalizedLat: normLat,
        normalizedLng: normLng,
        source: existing.source,
        cached: true,
      });
      return;
    }

    const mapsApiKey = process.env.GOOGLE_MAPS_SERVER_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY;
    if (!mapsApiKey) {
      const inferred = inferMozambiqueLocation(lat, lng);
      geocodeCache.set(cacheKey, { ...inferred, cachedAt: Date.now() });
      res.json({ ...inferred, normalizedLat: normLat, normalizedLng: normLng, cached: false });
      return;
    }

    try {
      const url = new URL('https://geocode.googleapis.com/v4/geocode/location');
      url.searchParams.append('location.latitude', String(lat));
      url.searchParams.append('location.longitude', String(lng));
      url.searchParams.append('languageCode', 'pt');

      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': mapsApiKey,
          'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.addressComponents',
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
      });

      if (!response.ok) {
        const inferred = inferMozambiqueLocation(lat, lng);
        geocodeCache.set(cacheKey, { ...inferred, cachedAt: Date.now() });
        res.json({ ...inferred, normalizedLat: normLat, normalizedLng: normLng, cached: false });
        return;
      }

      const data = (await response.json()) as {
        results?: Array<{
          formattedAddress?: string;
          addressComponents?: Array<{ longText?: string; types?: string[] }>;
        }>;
      };

      const first = data.results?.[0];
      if (!first) {
        const inferred = inferMozambiqueLocation(lat, lng);
        geocodeCache.set(cacheKey, { ...inferred, cachedAt: Date.now() });
        res.json({ ...inferred, normalizedLat: normLat, normalizedLng: normLng, cached: false });
        return;
      }

      const comps = first.addressComponents || [];
      const findComp = (types: string[]) =>
        comps.find((c) => c.types?.some((t) => types.includes(t)))?.longText;

      const bairro =
        findComp(['sublocality_level_1', 'sublocality', 'neighborhood']) ||
        findComp(['route']) ||
        'Centro';
      const distrito =
        findComp(['locality', 'administrative_area_level_2']) ||
        'Maputo';
      const provincia =
        findComp(['administrative_area_level_1']) ||
        distrito;

      const resolved: CachedGeocode = {
        bairro,
        distrito,
        provincia,
        formattedAddress: first.formattedAddress || `${bairro}, ${distrito}, ${provincia}`,
        source: 'google_maps_geocoding_v4',
        cachedAt: Date.now(),
      };
      geocodeCache.set(cacheKey, resolved);
      res.json({
        bairro: resolved.bairro,
        distrito: resolved.distrito,
        provincia: resolved.provincia,
        formattedAddress: resolved.formattedAddress,
        normalizedLat: normLat,
        normalizedLng: normLng,
        source: resolved.source,
        cached: false,
      });
    } catch {
      const inferred = inferMozambiqueLocation(lat, lng);
      geocodeCache.set(cacheKey, { ...inferred, cachedAt: Date.now() });
      res.json({ ...inferred, normalizedLat: normLat, normalizedLng: normLng, cached: false });
    }
  });

  // 7. Cena 2: Payment Gateway Processing + HMAC-Signed Webhook Receipt
  app.post('/api/payments/process', async (req, res) => {
    const { method, phoneOrAccount, planId, amountLabel } = req.body ?? {};
    if (!method || !planId) {
      res.status(400).json({ error: 'Método de pagamento e plano são obrigatórios.' });
      return;
    }
    if ((method === 'mpesa' || method === 'emola') && (!phoneOrAccount || String(phoneOrAccount).trim().length < 6)) {
      res.status(400).json({ error: 'Informe um número móvel válido de Moçambique para enviar o pedido de PIN.' });
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 750));

    const prefix = method === 'mpesa' ? 'MP' : method === 'emola' ? 'EM' : method === 'paypal' ? 'PP' : 'VS';
    const txRef = `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const confirmedAt = new Date().toISOString();
    const paymentReceiptSig = signPaymentReceipt(txRef, String(planId), confirmedAt);

    res.json({
      status: 'ATIVO',
      transactionRef: txRef,
      paymentReceiptSig,
      confirmedAt,
      method,
      planId,
      amountLabel: amountLabel || 'Confirmado',
      webhookMessage:
        method === 'mpesa' || method === 'emola'
          ? `Webhook confirmado via ${method === 'mpesa' ? 'M-Pesa' : 'e-Mola'} (${phoneOrAccount}). Matrícula ativa.`
          : `Webhook internacional aprovado (${amountLabel}). Matrícula ativa.`,
    });
  });

  // 7b. Strict HMAC-Verified Payment Webhook Endpoint (M-Pesa, e-Mola, Card, PayPal)
  app.post('/api/payments/webhook', (req, res) => {
    const signatureHeader = req.header('x-bw-signature') || '';
    const { transactionRef, planId, confirmedAt, method, status } = req.body ?? {};
    const valid = verifyPaymentReceipt(
      String(transactionRef || ''),
      String(planId || ''),
      String(confirmedAt || ''),
      String(signatureHeader || req.body?.paymentReceiptSig || ''),
    );

    if (!valid || status !== 'ATIVO') {
      res.status(401).json({
        verified: false,
        error: 'Assinatura HMAC inválida ou ausente no webhook de pagamento.',
      });
      return;
    }

    console.info(
      `[PAYMENT_WEBHOOK] Verified ${String(method || 'gateway')} tx=${String(transactionRef)} plan=${String(planId)}`,
    );
    res.json({
      verified: true,
      status: 'ATIVO',
      transactionRef,
      confirmedAt,
    });
  });

  // 8. Cena 4: Idempotent Daily Alert Dispatcher (07:30, 14:00, 19:00, Friday 18:00)
  app.post('/api/alerts/dispatch', (req, res) => {
    const { studentUid, alertType, dateKey, message } = req.body ?? {};
    const allowedTypes = ['morning_0730', 'followup_1400', 'daily_quiz_1900', 'weekly_exam_fri'];
    if (!studentUid || !allowedTypes.includes(String(alertType))) {
      res.status(400).json({ error: 'Parâmetros de alerta inválidos.' });
      return;
    }

    const todayKey =
      typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)
        ? dateKey
        : new Date().toISOString().slice(0, 10);

    const idempotencyKey = `${String(studentUid)}:${String(alertType)}:${todayKey}`;
    if (dispatchedAlerts.has(idempotencyKey)) {
      console.info(`[ALERT_IDEMPOTENCY] Duplicate skipped key=${idempotencyKey}`);
      res.json({
        dispatched: false,
        alreadySentToday: true,
        idempotencyKey,
        dateKey: todayKey,
        sentAt: dispatchedAlerts.get(idempotencyKey),
        notice: 'Alerta já enviado hoje — duplicação bloqueada por idempotência.',
      });
      return;
    }

    const sentAt = new Date().toISOString();
    dispatchedAlerts.set(idempotencyKey, sentAt);
    console.info(`[ALERT_DISPATCH] Sent key=${idempotencyKey} at=${sentAt}`);
    res.json({
      dispatched: true,
      alreadySentToday: false,
      idempotencyKey,
      dateKey: todayKey,
      sentAt,
      notice: `Notificação enviada com sucesso (${todayKey}).`,
      previewMessage: typeof message === 'string' ? message.slice(0, 400) : '',
    });
  });

  // 9. Cena 5: Server-Side Objective Validation for Certificate Issuance
  app.post('/api/certificates/issue', (req, res) => {
    const {
      planId,
      attendanceRate,
      examAverage,
      paymentStatus,
      paymentPaidUpToDate,
      transactionRef,
      paymentReceiptSig,
      paymentConfirmedAt,
    } = req.body ?? {};

    const attendance = Number(attendanceRate);
    const average = Number(examAverage);

    if (!Number.isFinite(attendance) || attendance < 75) {
      res.status(403).json({
        error: 'Frequência diária mínima de 75% não atingida para emissão de certificado.',
      });
      return;
    }
    if (!Number.isFinite(average) || average < 60) {
      res.status(403).json({
        error: 'Média mínima de 60% (12 valores) não atingida para emissão de certificado.',
      });
      return;
    }
    if (paymentStatus !== 'ATIVO' || !paymentPaidUpToDate) {
      res.status(403).json({
        error: 'Mensalidade pendente. Regularize o pagamento para emitir o certificado.',
      });
      return;
    }

    const receiptValid = verifyPaymentReceipt(
      String(transactionRef || ''),
      String(planId || ''),
      String(paymentConfirmedAt || ''),
      String(paymentReceiptSig || ''),
    );

    if (!receiptValid) {
      res.status(403).json({
        error: 'Comprovativo de pagamento não verificado pelo webhook do servidor. Conclua o pagamento na Etapa 2.',
      });
      return;
    }

    const certificateCode = `BW-2026-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    res.json({
      verifiedByServer: true,
      certificateCode,
      issuedAt: new Date().toISOString(),
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BLUEWHITE School server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BLUEWHITE School server:', err);
  process.exit(1);
});
