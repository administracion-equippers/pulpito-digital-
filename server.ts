import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const MONTHLY_BUDGET_CLP = 50000;
const ESTIMATED_COST_CLP_STANDARD = 40;
const ESTIMATED_COST_CLP_HD = 80;

interface MonthlyImageBudget {
  month: string;
  monthlyBudgetClp: number;
  estimatedSpentClp: number;
  remainingBudgetClp: number;
  imagesCount: number;
  estimatedMaxImagesRemaining: number;
  unitCostStandardClp: number;
  unitCostHdClp: number;
}

function getMonthlyImageBudget(mediaStorageDir: string): MonthlyImageBudget {
  const currentMonth = new Date().toISOString().slice(0, 7);
  const budgetPath = path.join(mediaStorageDir, 'monthly-image-budget.json');
  let imagesCount = 0;
  let estimatedSpentClp = 0;

  try {
    if (fs.existsSync(budgetPath)) {
      const parsed = JSON.parse(fs.readFileSync(budgetPath, 'utf8')) as {
        month?: string;
        imagesCount?: number;
        estimatedSpentClp?: number;
      };
      if (parsed.month === currentMonth) {
        if (typeof parsed.imagesCount === 'number' && parsed.imagesCount >= 0) {
          imagesCount = parsed.imagesCount;
        }
        if (typeof parsed.estimatedSpentClp === 'number' && parsed.estimatedSpentClp >= 0) {
          estimatedSpentClp = parsed.estimatedSpentClp;
        }
      }
    }
  } catch {
    imagesCount = 0;
    estimatedSpentClp = 0;
  }

  const remainingBudgetClp = Math.max(0, MONTHLY_BUDGET_CLP - estimatedSpentClp);
  return {
    month: currentMonth,
    monthlyBudgetClp: MONTHLY_BUDGET_CLP,
    estimatedSpentClp,
    remainingBudgetClp,
    imagesCount,
    estimatedMaxImagesRemaining: Math.floor(remainingBudgetClp / ESTIMATED_COST_CLP_STANDARD),
    unitCostStandardClp: ESTIMATED_COST_CLP_STANDARD,
    unitCostHdClp: ESTIMATED_COST_CLP_HD,
  };
}

function incrementMonthlyImageBudget(
  mediaStorageDir: string,
  modelUsed: string
): MonthlyImageBudget {
  const current = getMonthlyImageBudget(mediaStorageDir);
  const unitCost =
    modelUsed === 'gemini-nano-banana-2.1'
      ? ESTIMATED_COST_CLP_HD
      : ESTIMATED_COST_CLP_STANDARD;
  const nextCount = current.imagesCount + 1;
  const nextSpent = current.estimatedSpentClp + unitCost;
  const budgetPath = path.join(mediaStorageDir, 'monthly-image-budget.json');

  try {
    fs.writeFileSync(
      budgetPath,
      JSON.stringify(
        {
          month: current.month,
          imagesCount: nextCount,
          estimatedSpentClp: nextSpent,
        },
        null,
        2
      ),
      'utf8'
    );
  } catch (err) {
    console.warn('Could not persist monthly image budget:', err);
  }

  const remainingBudgetClp = Math.max(0, MONTHLY_BUDGET_CLP - nextSpent);
  return {
    month: current.month,
    monthlyBudgetClp: MONTHLY_BUDGET_CLP,
    estimatedSpentClp: nextSpent,
    remainingBudgetClp,
    imagesCount: nextCount,
    estimatedMaxImagesRemaining: Math.floor(remainingBudgetClp / ESTIMATED_COST_CLP_STANDARD),
    unitCostStandardClp: ESTIMATED_COST_CLP_STANDARD,
    unitCostHdClp: ESTIMATED_COST_CLP_HD,
  };
}

async function generateWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0],
  maxAttempts = 3
) {
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if ((msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429')) && attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, 1800 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

const SERMON_SYSTEM_INSTRUCTION = `Eres un asistente académico y homilético para predicadores, conferencistas y maestros bíblicos en "Púlpito Digital".
REGLAS ESTRICTAS:
1. Diferencia SIEMPRE de manera explícita entre:
   - TEXTO BÍBLICO: Citas bíblicas de referencia verificable (libro, capítulo, versículo). NUNCA inventes citas bíblicas ni atribuyas palabras nuevas a Dios como si fueran revelaciones verificadas. Si el usuario necesita una traducción con derechos de autor, incluye la referencia exacta para que la verifique en su Biblia o ingrese el texto autorizado.
   - INTERPRETACIÓN: Análisis contextual, histórico, literario y teológico del pasaje.
   - APLICACIÓN PRÁCTICA: Pasos concretos, claros y edificantes para la vida cotidiana.
2. Responde siempre en español claro, reverente, estructurado y profesional.
3. Todo el contenido es un borrador sugerido para que el predicador lo revise y edite antes de proyectar.`;

async function startServer() {
  const app = express();
  const mediaStorageDir = path.resolve(__dirname, '.pulpito-media');
  if (!fs.existsSync(mediaStorageDir)) {
    fs.mkdirSync(mediaStorageDir, { recursive: true });
  }

  app.use(express.json({ limit: '6mb' }));
  app.use('/generated-media', express.static(mediaStorageDir, { maxAge: '7d' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/gemini/image-quota', (_req, res) => {
    res.json({
      ...getMonthlyImageBudget(mediaStorageDir),
      defaultModel: 'gemini-3.1-flash-lite-image',
      lowCostMode: true,
    });
  });

  app.post(
    '/api/media/upload',
    express.raw({ type: ['image/*', 'video/*'], limit: '35mb' }),
    (req, res) => {
      try {
        const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
        const extMap: Record<string, string> = {
          'image/jpeg': 'jpg',
          'image/jpg': 'jpg',
          'image/png': 'png',
          'image/webp': 'webp',
          'image/gif': 'gif',
          'video/mp4': 'mp4',
          'video/webm': 'webm',
          'video/quicktime': 'mov',
        };
        const ext = extMap[contentType];
        if (!ext || !Buffer.isBuffer(req.body) || req.body.length === 0) {
          res.status(400).json({ error: 'Formato multimedia no compatible o archivo vacío.' });
          return;
        }
        const safeId = `med_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
        fs.writeFileSync(path.join(mediaStorageDir, safeId), req.body);
        res.json({
          url: `/generated-media/${safeId}`,
          mimeType: contentType,
          sizeBytes: req.body.length,
        });
      } catch (err) {
        console.error('Media upload error:', err);
        res.status(500).json({ error: 'No se pudo guardar el archivo multimedia.' });
      }
    }
  );

  app.post('/api/gemini/generate-image', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'La clave GEMINI_API_KEY no está configurada en el servidor. Configúrala en Settings > Secrets.',
      });
      return;
    }

    const {
      prompt,
      style,
      aspectRatio,
      quality,
      referenceImageUrl,
      originalImageUrl,
      previousPrompt,
      editHistory,
    } = req.body as {
      prompt?: string;
      style?: string;
      aspectRatio?: string;
      quality?: 'standard' | 'hd';
      referenceImageUrl?: string;
      originalImageUrl?: string;
      previousPrompt?: string;
      editHistory?: string[];
    };

    const cleanPrompt = (prompt || '').trim();
    if (!cleanPrompt) {
      res.status(400).json({ error: 'Describe la imagen que deseas crear con Gemini.' });
      return;
    }

    const currentBudget = getMonthlyImageBudget(mediaStorageDir);
    if (currentBudget.remainingBudgetClp < ESTIMATED_COST_CLP_STANDARD) {
      res.status(429).json({
        error: 'Alcanzaste el tope mensual estimado de $50.000 CLP configurado para Púlpito Digital. Se reinicia el próximo mes.',
        quota: currentBudget,
      });
      return;
    }

    const allowedRatios = new Set(['16:9', '4:3', '1:1', '3:4', '9:16']);
    const ratio = allowedRatios.has(aspectRatio || '') ? (aspectRatio as string) : '16:9';
    const requestedModel = quality === 'hd' ? 'gemini-nano-banana-2.1' : 'gemini-3.1-flash-lite-image';

    const styleHints: Record<string, string> = {
      cinematic: 'photorealistic cinematic photography, natural warm golden hour lighting, deep atmospheric shadows, ultra clean composition suitable for a church projection screen with no text or watermarks',
      oil_painting: 'reverent fine-art classical oil painting, warm chiaroscuro lighting, rich textured brushwork, peaceful spiritual atmosphere, no text or watermarks',
      minimalist: 'refined minimalist dark editorial background, soft golden light rays, clean uncluttered negative space for readable presentation typography, no text or watermarks',
      illustration: 'warm editorial biblical illustration, dignified natural landscapes, gentle atmospheric light, high contrast clarity, no text or watermarks',
    };
    const chosenStyleHint = styleHints[style || 'cinematic'] || styleHints.cinematic;

    const resolveImagePart = async (
      rawUrl?: string
    ): Promise<{ inlineData: { data: string; mimeType: string } } | null> => {
      if (!rawUrl || typeof rawUrl !== 'string') return null;
      const refUrl = rawUrl.trim();
      const mimeByExt = (name: string) => {
        const lower = name.toLowerCase();
        if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
        if (lower.endsWith('.webp')) return 'image/webp';
        if (lower.endsWith('.gif')) return 'image/gif';
        return 'image/png';
      };

      try {
        if (refUrl.startsWith('/generated-media/')) {
          const safeName = path.basename(refUrl);
          if (/^[a-zA-Z0-9_.-]+$/.test(safeName)) {
            const fullPath = path.join(mediaStorageDir, safeName);
            if (fs.existsSync(fullPath)) {
              const buf = fs.readFileSync(fullPath);
              return {
                inlineData: { data: buf.toString('base64'), mimeType: mimeByExt(safeName) },
              };
            }
          }
        } else if (refUrl.startsWith('/src/assets/images/')) {
          const safeName = path.basename(refUrl);
          if (/^[a-zA-Z0-9_.-]+$/.test(safeName)) {
            const fullPath = path.resolve(__dirname, 'src', 'assets', 'images', safeName);
            if (fs.existsSync(fullPath)) {
              const buf = fs.readFileSync(fullPath);
              return {
                inlineData: { data: buf.toString('base64'), mimeType: mimeByExt(safeName) },
              };
            }
          }
        } else if (refUrl.startsWith('https://')) {
          const imgResp = await fetch(refUrl);
          const contentType = (imgResp.headers.get('content-type') || '')
            .split(';')[0]
            .trim()
            .toLowerCase();
          if (imgResp.ok && contentType.startsWith('image/')) {
            const arr = await imgResp.arrayBuffer();
            if (arr.byteLength > 0 && arr.byteLength <= 15 * 1024 * 1024) {
              return {
                inlineData: {
                  data: Buffer.from(arr).toString('base64'),
                  mimeType: contentType,
                },
              };
            }
          }
        }
      } catch (refErr) {
        console.warn('Could not load reference image for editing:', refErr);
      }
      return null;
    };

    const refPart = await resolveImagePart(referenceImageUrl);
    const origPart =
      originalImageUrl && originalImageUrl !== referenceImageUrl
        ? await resolveImagePart(originalImageUrl)
        : null;

    const historyContext = Array.isArray(editHistory) && editHistory.length > 0
      ? editHistory.slice(-6).join(' -> ')
      : previousPrompt || '';

    const parts =
      origPart && refPart
        ? [
            origPart,
            refPart,
            {
              text: `Image 1 is the original character and scene anchor. Image 2 is the latest edited version you must modify. Strictly preserve the exact same character identity, age, face, clothing, lighting mood, and artistic style across Image 1 and Image 2 while keeping all previous steps (${historyContext}). Apply ONLY this next requested change to Image 2: ${cleanPrompt}. Style guidance: ${chosenStyleHint}. Do not add any text or watermarks.`,
            },
          ]
        : refPart
        ? [
            refPart,
            {
              text: `Edit the attached reference image while strictly preserving the exact same subject, character age, facial features, clothing, artistic style, lighting tone, and visual continuity${historyContext ? ` (previous scene context: ${historyContext})` : ''}. Apply only this requested change cleanly: ${cleanPrompt}. Style guidance: ${chosenStyleHint}. Do not add text or watermarks.`,
            },
          ]
        : [{ text: `${cleanPrompt}. Style: ${chosenStyleHint}.` }];

    let activeModel = requestedModel;
    try {
      let response;
      try {
        response = await generateWithRetry(ai, {
          model: activeModel,
          contents: { parts },
          config: {
            imageConfig: {
              aspectRatio: ratio,
              ...(activeModel === 'gemini-nano-banana-2.1' ? { imageSize: '1K' } : {}),
            },
          },
        });
      } catch (primaryErr) {
        const primaryMsg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
        const isRateOrQuota =
          primaryMsg.includes('429') ||
          primaryMsg.includes('RESOURCE_EXHAUSTED') ||
          primaryMsg.includes('503') ||
          primaryMsg.includes('UNAVAILABLE');
        // Automatic low-cost fallback if HD model hits quota/rate limit
        if (activeModel !== 'gemini-3.1-flash-lite-image' && isRateOrQuota) {
          activeModel = 'gemini-3.1-flash-lite-image';
          response = await generateWithRetry(ai, {
            model: activeModel,
            contents: { parts },
            config: {
              imageConfig: {
                aspectRatio: ratio,
              },
            },
          });
        } else {
          throw primaryErr;
        }
      }

      let base64Data = '';
      let mimeType = 'image/png';
      let caption = '';

      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          base64Data = part.inlineData.data;
          mimeType = part.inlineData.mimeType ?? 'image/png';
        } else if (part.text) {
          caption += part.text;
        }
      }

      if (!base64Data) {
        res.status(502).json({
          error: 'Gemini no devolvió una imagen para esa descripción. Intenta reformularla con más detalle visual.',
          quota: getMonthlyImageBudget(mediaStorageDir),
        });
        return;
      }

      const ext = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
      const filename = `ai_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const buffer = Buffer.from(base64Data, 'base64');
      fs.writeFileSync(path.join(mediaStorageDir, filename), buffer);

      const updatedBudget = incrementMonthlyImageBudget(mediaStorageDir, activeModel);

      res.json({
        imageUrl: `/generated-media/${filename}`,
        mimeType,
        sizeBytes: buffer.length,
        caption: caption.trim(),
        modelUsed: activeModel,
        editedFromReference: Boolean(refPart),
        quota: updatedBudget,
      });
    } catch (err) {
      console.error('Gemini Image Generation Error:', err);
      const rawMsg = err instanceof Error ? err.message : 'Error al generar imagen con Gemini.';
      let status = 500;
      let friendly = rawMsg;
      if (rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE')) {
        status = 503;
        friendly = 'El servicio de generación de imágenes tiene alta demanda temporal. Intenta de nuevo en unos segundos.';
      } else if (rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')) {
        status = 429;
        friendly = 'Tu clave actual de Gemini no tiene cuota disponible en Google AI. Conecta la clave del proyecto con facturación compartida (EQ 4x4) en Settings > Secrets para generar y editar sin límites diarios.';
      } else if (rawMsg.includes('403') || rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('API_KEY_INVALID')) {
        status = 403;
        friendly = 'Verifica que tu clave GEMINI_API_KEY habilitada para modelos de pago esté activa en Settings > Secrets.';
      }
      res.status(status).json({ error: friendly, quota: getMonthlyImageBudget(mediaStorageDir) });
    }
  });

  app.post('/api/gemini/sermon-assistant', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'La clave GEMINI_API_KEY no está configurada en el servidor. Configúrala en el panel Settings > Secrets.',
      });
      return;
    }

    const { action, topic, scripture, audience, sermonText, tone } = req.body as {
      action?: string;
      topic?: string;
      scripture?: string;
      audience?: string;
      sermonText?: string;
      tone?: string;
    };

    if (!action) {
      res.status(400).json({ error: 'Debes especificar una acción para el asistente.' });
      return;
    }

    try {
      if (action === 'convert_to_slides') {
        const sourceText = (sermonText || topic || '').trim();
        if (!sourceText) {
          res.status(400).json({ error: 'Ingresa el texto o bosquejo de la prédica para convertirlo en diapositivas.' });
          return;
        }

        const response = await generateWithRetry(ai, {
          model: 'gemini-4-hydrogen',
          contents: `Convierte el siguiente mensaje o bosquejo en una secuencia de 6 a 10 diapositivas profesionales 16:9 listas para revisión del predicador.
Usa únicamente estas plantillas válidas: conference_title, bible_verse, impact_quote, explanatory_text, congregation_question, conclusion.
En diapositivas bible_verse, indica la referencia exacta en scriptureRef y el texto breve o nota en scriptureText sin inventar versículos.

Mensaje:
${sourceText}`,
          config: {
            systemInstruction: SERMON_SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING, description: 'Breve resumen editorial de la estructura sugerida.' },
                slides: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      template: {
                        type: Type.STRING,
                        description: 'conference_title | bible_verse | impact_quote | explanatory_text | congregation_question | conclusion',
                      },
                      title: { type: Type.STRING },
                      subtitle: { type: Type.STRING },
                      body: { type: Type.STRING },
                      scriptureRef: { type: Type.STRING },
                      scriptureText: { type: Type.STRING },
                    },
                    required: ['template', 'title'],
                  },
                },
              },
              required: ['summary', 'slides'],
            },
          },
        });

        const parsed = JSON.parse((response.text ?? '{}').trim() || '{}');
        res.json({ result: parsed, mode: 'slides' });
        return;
      }

      if (action === 'suggest_composition') {
        const response = await generateWithRetry(ai, {
          model: 'gemini-4-hydrogen',
          contents: `Analiza esta diapositiva y su contexto bíblico para sugerir 3 composiciones visuales profesionales en formato 16:9:
Tema/Título actual: ${topic || 'Sin título'}
Pasaje o referencia: ${scripture || 'No especificado'}
Contenido/Cuerpo: ${sermonText || 'Sin texto adicional'}

Usa únicamente estas opciones válidas:
- template: conference_title | bible_verse | impact_quote | explanatory_text | congregation_question | image_with_text | conclusion
- stylePreset: cinematic | biblical | minimalist | elegant | modern | inspirational | dark | luminous
- textPosition: top-left | top-center | top-right | middle-left | center | middle-right | bottom-left | bottom-center | bottom-right`,
          config: {
            systemInstruction: SERMON_SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                suggestions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      rationale: { type: Type.STRING },
                      template: { type: Type.STRING },
                      stylePreset: { type: Type.STRING },
                      textPosition: { type: Type.STRING },
                      suggestedImagePrompt: { type: Type.STRING },
                    },
                    required: ['name', 'rationale', 'template', 'stylePreset', 'textPosition', 'suggestedImagePrompt'],
                  },
                },
              },
              required: ['suggestions'],
            },
          },
        });

        const parsed = JSON.parse((response.text ?? '{}').trim() || '{}');
        res.json({ result: parsed, mode: 'compositions' });
        return;
      }

      if (action === 'propose_images') {
        const response = await generateWithRetry(ai, {
          model: 'gemini-4-hydrogen',
          contents: `Propón 4 conceptos visuales respetuosos, elegantes y cinematográficos para ilustrar un mensaje sobre:
Tema: ${topic || 'Sin tema especificado'}
Pasaje base: ${scripture || 'No especificado'}
Contexto/Audiencia: ${audience || 'Congregación general'}

Para cada propuesta incluye: título corto, escena visual recomendada, momento del mensaje en que usarla, y una descripción fotográfica limpia para buscar o generar fondos.`,
          config: {
            systemInstruction: SERMON_SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                proposals: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      moment: { type: Type.STRING },
                      visualDescription: { type: Type.STRING },
                      suggestedCategory: { type: Type.STRING },
                    },
                    required: ['title', 'moment', 'visualDescription', 'suggestedCategory'],
                  },
                },
              },
              required: ['proposals'],
            },
          },
        });

        const parsed = JSON.parse((response.text ?? '{}').trim() || '{}');
        res.json({ result: parsed, mode: 'images' });
        return;
      }

      const actionPrompts: Record<string, string> = {
        develop_theme: `Desarrolla un estudio temático bíblico profundo sobre: "${topic || ''}". Pasaje sugerido: "${scripture || 'A criterio bíblico verificado'}". Audiencia: "${audience || 'Congregación general'}". Tono: "${tone || 'Pastoral y claro'}".`,
        outline: `Crea un esquema completo de predicación/conferencia sobre "${topic || ''}" basado en "${scripture || 'pasaje bíblico apropiado'}" para "${audience || 'audiencia general'}". Incluye: Título, Objetivo del mensaje, Introducción, 3 puntos principales con subpuntos, Conclusión y Momento de reflexión.`,
        introduction: `Redacta 2 propuestas de introducción cautivadoras y reverentes para un mensaje sobre "${topic || ''}" (${scripture || 'sin pasaje especificado'}), dirigidas a "${audience || 'congregación general'}".`,
        main_points: `Desarrolla 3 o 4 puntos principales sólidos con transiciones claras para "${topic || ''}" (${scripture || ''}), diferenciando Texto Bíblico, Interpretación y Aplicación Práctica.`,
        cross_references: `Identifica conexiones bíblicas relevantes y verificables relacionadas con "${topic || ''}" y "${scripture || ''}". Explica la relación teológica entre los pasajes sin inventar citas.`,
        practical_application: `Propón aplicaciones prácticas concretas (personal, familiar y comunitaria) para un mensaje sobre "${topic || ''}" (${scripture || ''}).`,
        conclusion_prayer: `Prepara una conclusión clara, un llamado a la reflexión y una guía de oración pastoral coherente con "${topic || ''}" (${scripture || ''}).`,
      };

      const prompt = actionPrompts[action] || `Ayuda al predicador con la siguiente solicitud: ${topic || sermonText || ''}`;

      const response = await generateWithRetry(ai, {
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: SERMON_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              biblicalTextSection: {
                type: Type.STRING,
                description: 'Referencias bíblicas verificables y análisis textual objetivo (sin inventar citas).',
              },
              interpretationSection: {
                type: Type.STRING,
                description: 'Interpretación contextual, histórico y desarrollo teológico.',
              },
              practicalApplicationSection: {
                type: Type.STRING,
                description: 'Aplicaciones prácticas para la vida diaria y reflexión.',
              },
              outlineFields: {
                type: Type.OBJECT,
                properties: {
                  objective: { type: Type.STRING },
                  introduction: { type: Type.STRING },
                  development: { type: Type.STRING },
                  conclusion: { type: Type.STRING },
                  mainScripture: { type: Type.STRING },
                },
              },
            },
            required: ['title', 'biblicalTextSection', 'interpretationSection', 'practicalApplicationSection'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim() || '{}');
      res.json({ result: parsed, mode: 'structured_text' });
    } catch (err) {
      console.error('Gemini API Error:', err);
      const rawMsg = err instanceof Error ? err.message : 'Error inesperado al consultar Gemini.';
      const friendly =
        rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE')
          ? 'El servicio de inteligencia artificial tiene alta demanda temporal en este momento. Intenta nuevamente en unos segundos.'
          : rawMsg;
      res.status(500).json({ error: friendly });
    }
  });

  // Spanish Bible chapter & search endpoints (RV1960, NTV, LBLA)
  const ALLOWED_BIBLE_TRANSLATIONS = new Set(['RV1960', 'NTV', 'LBLA']);
  const bibleChapterCache = new Map<string, { verse: number; text: string }[]>();

  const cleanBibleHtml = (raw: string): string =>
    raw
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<sup[^>]*>.*?<\/sup>/gi, '')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/&amp;/gi, '&')
      .replace(/\s+/g, ' ')
      .trim();

  app.get('/api/bible/chapter', async (req, res) => {
    const translation = String(req.query.translation || 'RV1960').toUpperCase();
    const book = Number(req.query.book);
    const chapter = Number(req.query.chapter);

    if (!ALLOWED_BIBLE_TRANSLATIONS.has(translation)) {
      res.status(400).json({ error: 'Traducción no soportada en consulta en línea.' });
      return;
    }
    if (!Number.isInteger(book) || book < 1 || book > 66) {
      res.status(400).json({ error: 'Número de libro inválido (1-66).' });
      return;
    }
    if (!Number.isInteger(chapter) || chapter < 1 || chapter > 150) {
      res.status(400).json({ error: 'Número de capítulo inválido.' });
      return;
    }

    const cacheKey = `${translation}:${book}:${chapter}`;
    const cached = bibleChapterCache.get(cacheKey);
    if (cached) {
      res.json({ translation, book, chapter, verses: cached });
      return;
    }

    try {
      const upstream = await fetch(
        `https://bolls.life/get-text/${encodeURIComponent(translation)}/${book}/${chapter}/`,
        { signal: AbortSignal.timeout(7000) }
      );
      if (!upstream.ok) {
        res.status(502).json({ error: 'No se pudo obtener el capítulo bíblico.' });
        return;
      }
      const data = (await upstream.json()) as Array<{ verse?: number; text?: string }>;
      const verses = Array.isArray(data)
        ? data
            .filter((v) => typeof v.verse === 'number' && typeof v.text === 'string')
            .map((v) => ({
              verse: Number(v.verse),
              text: cleanBibleHtml(String(v.text)),
            }))
            .sort((a, b) => a.verse - b.verse)
        : [];

      if (verses.length > 0) {
        if (bibleChapterCache.size > 400) {
          const oldest = bibleChapterCache.keys().next().value;
          if (oldest) bibleChapterCache.delete(oldest);
        }
        bibleChapterCache.set(cacheKey, verses);
      }

      res.json({ translation, book, chapter, verses });
    } catch {
      res.status(502).json({ error: 'No hay conexión con el servicio bíblico en este momento.' });
    }
  });

  app.get('/api/bible/search', async (req, res) => {
    const translation = String(req.query.translation || 'RV1960').toUpperCase();
    const q = String(req.query.q || '').trim();
    if (!ALLOWED_BIBLE_TRANSLATIONS.has(translation) || q.length < 2) {
      res.json({ results: [] });
      return;
    }
    try {
      const upstream = await fetch(
        `https://bolls.life/v2/find/${encodeURIComponent(translation)}?search=${encodeURIComponent(q)}&match_case=false&match_whole=false`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (!upstream.ok) {
        res.json({ results: [] });
        return;
      }
      const data = (await upstream.json()) as {
        results?: Array<{ book?: number; chapter?: number; verse?: number; text?: string }>;
      };
      const results = Array.isArray(data.results)
        ? data.results.slice(0, 30).map((r) => ({
            book: Number(r.book || 1),
            chapter: Number(r.chapter || 1),
            verse: Number(r.verse || 1),
            text: cleanBibleHtml(String(r.text || '')),
          }))
        : [];
      res.json({ results });
    } catch {
      res.json({ results: [] });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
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
    console.log(`Púlpito Digital server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
