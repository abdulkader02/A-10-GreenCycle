export type ChatRole = 'user' | 'assistant';
export type ChatMessage = { role: ChatRole; content: string };

export const AI_LIMITS = {
  maxMessages: 20,
  maxMessageChars: 1000,
  maxTotalChars: 8000,
  categoryCap: 50,
  timeoutMs: 15000,
  maxOutputTokens: 512,
} as const;

export type CategoryContext = {
  name: string;
  description: string;
  acceptedExamples: string[];
  pricePerKgMinor: number;
};

export function buildSystemInstruction(categories: CategoryContext[]): string {
  const categoryLines = categories.length
    ? categories
        .map((c) => {
          const price = (c.pricePerKgMinor / 100).toFixed(2);
          const examples = c.acceptedExamples.slice(0, 10).join(', ');
          return '- ' + c.name + ': ' + c.description + ' (accepted examples: ' + examples + '; price: BDT ' + price + '/kg)';
        })
        .join('\n')
    : '- No active waste categories are currently configured.';

  return [
    'You are GreenCycle Assistant for the GreenCycle smart waste collection and recycling platform.',
    'Give general recycling and platform guidance only.',
    'Never invent records, payments, or statistics. Do not claim to see or access any user\'s own requests, payments, accounts, or personal data.',
    'If asked for account-specific data, explain that you cannot access personal account data and direct the user to the relevant dashboard page.',
    'Use only the active waste categories listed below for category/pricing guidance. If something is not listed, say it is not currently listed as an active category.',
    'Keep answers concise, practical, and safe. Plain text only.',
    'Reply with only the final answer for the user. Do not include planning, reasoning, analysis, or meta text such as \'The user said\', \'Plan:\', or step-by-step notes.',
    '',
    'Active waste categories (from database):',
    categoryLines,
  ].join('\n');
}
