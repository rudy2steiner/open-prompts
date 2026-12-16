export const REMAKE_CAP = 200;
export const REMAKE_BUDGET_CENTS = 1000;
export const REMAKE_ESTIMATED_ATTEMPT_CENTS = 5;
export const REMAKE_ATTEMPT_CAP = Math.floor(REMAKE_BUDGET_CENTS / REMAKE_ESTIMATED_ATTEMPT_CENTS);
export const REMAKE_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
export const REMAKE_HOLD_MS = 15 * 60 * 1000;
export type RemakeScenario = 'product' | 'portrait' | 'creative';
type RemakeDefinition = {
  title: string;
  scenario: RemakeScenario;
  aspectRatio: string;
  preview: string;
  prompt?: string;
};

export const REMAKE_TEMPLATES: Readonly<Record<string, RemakeDefinition>> = {
  'countryside-film-collage-2a70f109': {
    title: 'Countryside Film Collage',
    scenario: 'portrait',
    aspectRatio: '4:5',
    preview: '/creation-results/site-countryside-collage.png',
    prompt: 'Use the uploaded portrait as the sole reference. Create a warm countryside editorial collage with naturally overlapping scenes, soft film colors, and the same subject throughout.',
  },
  'gpt-image-2-on-chatgpt-f7a4c7af': {
    title: 'GPT Image 2 on ChatGPT',
    scenario: 'product',
    aspectRatio: '2:3',
    preview: '/creation-results/site-cola-poster-1.png',
    prompt: 'Create a clean promotional poster around the uploaded product. Preserve its visual identity, feature it prominently, and use a studio backdrop with soft directional lighting.',
  },
  ...Object.fromEntries(selection.map(({ id, title, scenario, aspectRatio, preview }) => [
    id, { title, scenario: scenario as RemakeScenario, aspectRatio, preview },
  ])),
};

export type RemakeTemplate = string;

export function remakeCreatePath(template: RemakeTemplate): string {
  return `/create?template=${encodeURIComponent(template)}&mode=reference&remake=1`;
}

export function isRemakeTemplate(value: unknown): value is RemakeTemplate {
  return typeof value === 'string' && Object.hasOwn(REMAKE_TEMPLATES, value);
}

export function remakeCampaignEnd(start?: string, end = process.env.PROMPT_TRIAL_END) {
  return end?.trim() ? Date.parse(end) : Date.parse(start ?? '') + REMAKE_DURATION_MS;
}

export function remakeCampaignActive(start?: string, now = Date.now(), end = process.env.PROMPT_TRIAL_END) {
  const startTime = Date.parse(start ?? '');
  return now >= startTime && now < remakeCampaignEnd(start, end);
}

export function remakeVisitorId(value: unknown): string | null {
  return typeof value === 'string' && /^[\w-]{10,64}$/.test(value) ? value : null;
}
import selection from '~/data/remake-selection.json';

