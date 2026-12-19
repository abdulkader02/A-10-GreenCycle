import { WasteCategory } from '../../models/WasteCategory.js';
import { AppError } from '../../lib/errors.js';
import { AI_LIMITS, buildSystemInstruction, type CategoryContext, type ChatMessage, type ChatRole } from './ai.prompt.js';

export type AiConfig = {
  geminiApiKey?: string;
  geminiModel: string;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseMessages(body: unknown): ChatMessage[] {
  if (!isObject(body)) throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object.');
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== 'messages') {
    throw new AppError(400, 'VALIDATION_ERROR', 'Body must contain only messages.');
  }
  const raw = body.messages;
  if (!Array.isArray(raw)) throw new AppError(400, 'VALIDATION_ERROR', 'messages must be an array.');
  if (raw.length < 1) throw new AppError(400, 'VALIDATION_ERROR', 'At least one message is required.');
  if (raw.length > AI_LIMITS.maxMessages) {
    throw new AppError(400, 'VALIDATION_ERROR', 'At most ' + AI_LIMITS.maxMessages + ' messages are allowed.');
  }

  let total = 0;
  const messages: ChatMessage[] = [];
  for (const item of raw) {
    if (!isObject(item)) throw new AppError(400, 'VALIDATION_ERROR', 'Each message must be an object.');
    const itemKeys = Object.keys(item);
    if (itemKeys.length !== 2 || !itemKeys.includes('role') || !itemKeys.includes('content')) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Each message must contain only role and content.');
    }
    const role = item.role;
    const content = item.content;
    if (role !== 'user' && role !== 'assistant') {
      throw new AppError(400, 'VALIDATION_ERROR', 'Message role must be user or assistant.');
    }
    if (typeof content !== 'string') {
      throw new AppError(400, 'VALIDATION_ERROR', 'Message content must be a string.');
    }
    const trimmed = content.trim();
    if (!trimmed) throw new AppError(400, 'VALIDATION_ERROR', 'Message content cannot be empty.');
    if (trimmed.length > AI_LIMITS.maxMessageChars) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Each message must be at most ' + AI_LIMITS.maxMessageChars + ' characters.');
    }
    total += trimmed.length;
    if (total > AI_LIMITS.maxTotalChars) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Total message content must be at most ' + AI_LIMITS.maxTotalChars + ' characters.');
    }
    messages.push({ role: role as ChatRole, content: trimmed });
  }

  const last = messages[messages.length - 1];
  if (!last || last.role !== 'user') {
    throw new AppError(400, 'VALIDATION_ERROR', 'The last message must be from the user.');
  }
  return messages;
}

async function loadActiveCategories(): Promise<CategoryContext[]> {
  const docs = await WasteCategory.find({ isActive: true })
    .sort({ name: 1 })
    .limit(AI_LIMITS.categoryCap)
    .select('name description acceptedExamples pricePerKgMinor')
    .lean();
  return docs.map((d) => ({
    name: d.name,
    description: d.description,
    acceptedExamples: Array.isArray(d.acceptedExamples) ? d.acceptedExamples.filter((x): x is string => typeof x === 'string').slice(0, 20) : [],
    pricePerKgMinor: typeof d.pricePerKgMinor === 'number' ? d.pricePerKgMinor : 0,
  }));
}

function toGeminiContents(messages: ChatMessage[]) {
  return messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
}

function extractReply(payload: unknown): string {
  if (!isObject(payload)) throw new AppError(502, 'AI_UPSTREAM_ERROR', 'AI service returned an invalid response.');
  const candidates = payload.candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) {
    throw new AppError(502, 'AI_UPSTREAM_ERROR', 'AI service returned no response.');
  }
  const first = candidates[0];
  if (!isObject(first)) throw new AppError(502, 'AI_UPSTREAM_ERROR', 'AI service returned an invalid response.');
  const content = first.content;
  if (!isObject(content) || !Array.isArray(content.parts)) {
    throw new AppError(502, 'AI_UPSTREAM_ERROR', 'AI service returned an invalid response.');
  }
  const text = content.parts
    .map((p) => (isObject(p) && typeof p.text === 'string' && p.thought !== true ? p.text : ''))
    .join('')
    .trim();
  if (!text) throw new AppError(502, 'AI_UPSTREAM_ERROR', 'AI service returned an empty response.');
  return text;
}

export async function createChatReply(input: { body: unknown; config: AiConfig }): Promise<{ reply: string }> {
  const messages = parseMessages(input.body);
  if (!input.config.geminiApiKey) {
    throw new AppError(503, 'AI_NOT_CONFIGURED', 'AI assistant is not configured.');
  }

  const categories = await loadActiveCategories();
  const systemInstruction = buildSystemInstruction(categories);

  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(input.config.geminiModel) + ':generateContent';
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': input.config.geminiApiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: toGeminiContents(messages),
        generationConfig: {
          maxOutputTokens: AI_LIMITS.maxOutputTokens,
          temperature: 0.2,
        },
      }),
      signal: AbortSignal.timeout(AI_LIMITS.timeoutMs),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError')) {
      console.error('[ai] chat failed code=AI_TIMEOUT status=504');
      throw new AppError(504, 'AI_TIMEOUT', 'AI assistant timed out.');
    }
    console.error('[ai] chat failed code=AI_UPSTREAM_ERROR status=502');
    throw new AppError(502, 'AI_UPSTREAM_ERROR', 'AI assistant is unavailable.');
  }

  if (!response.ok) {
    console.error('[ai] chat failed code=AI_UPSTREAM_ERROR status=' + response.status);
    if (response.status === 429) {
      throw new AppError(429, 'RATE_LIMITED', 'AI assistant is rate limited. Please try again later.');
    }
    if (response.status === 500 || response.status === 502 || response.status === 503 || response.status === 504) {
      throw new AppError(502, 'AI_UPSTREAM_ERROR', 'The assistant is busy right now. Please try again in a moment.');
    }
    throw new AppError(502, 'AI_UPSTREAM_ERROR', 'AI assistant request failed.');
  }

  const payload = (await response.json().catch(() => null)) as unknown;
  return { reply: extractReply(payload) };
}
