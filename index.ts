/**
 * Nano-GPT Provider Extension
 *
 * A custom AI provider for Nano-GPT (nano-gpt.com), an AI model gateway
 * that provides access to multiple model providers through a unified OpenAI-compatible API.
 *
 * Nano-GPT Pricing Model:
 * - Subscription: 2000 messages/day, 60K tokens/month (OpenSource models)
 * - Pay-as-you-go: Paid models (pay per token used)
 *
 * Features:
 * - Dynamic model discovery via Nano-GPT API
 * - /subscription - Show subscription models (2000 msg/day, 60K tokens/month)
 * - /paid - Show pay-as-you-go models (pay per token)
 * - /all - Show all available models
 * - Persist selected models in ~/.pi/agent/models.json
 *
 * Usage:
 *   1. Set NANOGPT_API_KEY environment variable:
 *      export NANOGPT_API_KEY=your-api-key
 *
 *   2. Start pi and use the commands:
 *      pi
 *      /subscription        # Show subscription models
 *      /paid              # Show pay-as-you-go models
 *      /all               # Show all models
 *
 *   3. Select a model:
 *      /model openai/gpt-4o
 */

import type { ExtensionAPI } from '@mariozechner/pi-coding-agent';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

// Nano-GPT API endpoints
const NANOGPT_BASE_URL = 'https://nano-gpt.com';

/**
 * Nano-GPT Explore API Response (for getting subscription vendors)
 */
interface NanoGPTExploreResponse {
  data: NanoGPTExploreModel[];
  meta: {
    total: number;
    limit: number;
    offset: number;
  };
}

interface NanoGPTExploreModel {
  id: string;
  name: string;
  description: string;
  provider: string;
  iconUrl: string;
  dateAdded: string;
  usageCount: number;
  category: string;
  capabilities: string[];
  maxInputTokens: number;
  maxOutputTokens: number;
  inputRate: number;
  outputRate: number;
  formattedInputRate: string;
  formattedOutputRate: string;
  hasAlternateProviders: boolean;
}

/**
 * Nano-GPT Model Interface
 * Based on official API documentation
 * https://docs.nano-gpt.com/api-reference/endpoint/models
 */
export interface NanoGPTModel {
  // Basic fields (always present)
  id: string;
  object: string;
  created: number;
  owned_by: string;

  // Enhanced fields (detailed=true)
  name?: string;
  description?: string;
  context_length?: number;
  max_output_tokens?: number;

  capabilities?: {
    vision?: boolean;
    audio?: boolean;
    video?: boolean;
    tool_calling?: boolean; // NOTE: API uses 'tool_calling', not 'function_calling'
    streaming?: boolean;
    reasoning?: boolean;
  };

  pricing?: {
    prompt: number;
    completion: number;
    currency: string;
    unit: string;
  };

  icon_url?: string;
  cost_estimate?: string;
  category?: string;
}

/**
 * Nano-GPT API Response Interface
 */
interface NanoGPTModelsResponse {
  object: string;
  data: NanoGPTModel[];
}

/**
 * Model type for subscription tracking
 */
type NanoGPTModelWithSubscription = NanoGPTModel & {
  isSubscription?: boolean;
};

/**
 * Extract subscription vendors directly from subscription models
 * This ensures all models have their vendors available in the selection UI
 */
export function extractVendorsFromModels(models: NanoGPTModel[]): string[] {
  const vendorSet = new Set<string>();

  for (const model of models) {
    let label = getModelProviderLabel(model);
    if (label && label !== 'other') {
      // Rename organization-owner to Others
      if (
        label.toLowerCase().includes('organization') ||
        label.toLowerCase().includes('owner')
      ) {
        label = 'Others';
      }
      vendorSet.add(label);
    }
  }

  return Array.from(vendorSet).sort();
}

/**
 * Fetch models from Nano-GPT API with error handling
 */
export async function fetchNanoGPTModels(
  apiKey: string,
  endpoint: string,
): Promise<NanoGPTModel[]> {
  const url = `${NANOGPT_BASE_URL}${endpoint}?detailed=true`;

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'x-api-key': apiKey,
    },
  });

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error('Invalid API key. Please check your NANOGPT_API_KEY.');
    }
    if (response.status === 429) {
      throw new Error('Rate limit exceeded. Please try again later.');
    }
    throw new Error(
      `Nano-GPT API error: ${response.status} ${response.statusText}`,
    );
  }

  const data = (await response.json()) as NanoGPTModelsResponse;
  return data.data || [];
}

/**
 * Get model capabilities as text (no emojis)
 */
export function getCapabilityText(model: NanoGPTModel): string {
  const caps: string[] = [];
  if (model.capabilities?.vision) caps.push('[Vision]');
  if (model.capabilities?.audio) caps.push('[Audio]');
  if (model.capabilities?.video) caps.push('[Video]');
  if (model.capabilities?.tool_calling) caps.push('[Tools]');
  if (model.capabilities?.reasoning) caps.push('[Reasoning]');
  return caps.length > 0 ? caps.join(' ') : '[Text]';
}

/**
 * Format model for display in UI (clean, no emojis)
 */
export function formatModelForDisplay(
  model: NanoGPTModel,
  showPricing: boolean = true,
): string {
  const capabilities = getCapabilityText(model);
  const context = model.context_length
    ? `${(model.context_length / 1000).toFixed(0)}K`
    : 'N/A';

  let pricingText = '';
  if (showPricing && model.pricing) {
    pricingText = `$${model.pricing.prompt}/${model.pricing.completion} per M`;
  } else if (!showPricing) {
    pricingText = 'Free with subscription (2000 msg/day, 60K/month)';
  } else {
    pricingText = 'Free with subscription';
  }

  return `${model.name || model.id}
    ${capabilities} | ${pricingText} | Context: ${context}`;
}

/**
 * Filter models by capability type
 */
export function filterModelsByCapability(
  models: NanoGPTModel[],
  capability: string,
): NanoGPTModel[] {
  switch (capability) {
    case 'vision':
    case 'image':
      return models.filter((m) => m.capabilities?.vision);
    case 'audio':
      return models.filter((m) => m.capabilities?.audio);
    case 'video':
      return models.filter((m) => m.capabilities?.video);
    case 'tool_calling':
    case 'function_calling':
    case 'tools':
      return models.filter((m) => m.capabilities?.tool_calling);
    case 'reasoning':
      return models.filter((m) => m.capabilities?.reasoning);
    case 'text':
    default:
      return models;
  }
}

/**
 * Normalize provider/vendor names for matching across endpoints.
 */
export function normalizeProviderName(
  value: string | undefined | null,
): string {
  return (value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Extract possible provider keys from a model.
 * Some endpoints use `owned_by`, others can be inferred from `id` prefix (provider/model).
 */
export function getModelProviderKeys(model: NanoGPTModel): string[] {
  const keys = new Set<string>();

  if (model.owned_by) {
    const normalized = normalizeProviderName(model.owned_by);
    if (normalized) keys.add(normalized);
  }

  if (model.id && model.id.includes('/')) {
    const prefix = model.id.split('/')[0];
    const normalized = normalizeProviderName(prefix);
    if (normalized) keys.add(normalized);
  }

  return Array.from(keys);
}

/**
 * Robust provider match between UI selection/vendor list and model metadata.
 */
export function modelMatchesProvider(
  model: NanoGPTModel,
  selectedProvider: string,
): boolean {
  const target = normalizeProviderName(selectedProvider);
  if (!target) return false;

  const keys = getModelProviderKeys(model);
  return keys.some(
    (k) => k === target || k.includes(target) || target.includes(k),
  );
}

/**
 * Provider label to display in UI.
 */
export function getModelProviderLabel(model: NanoGPTModel): string {
  if (model.owned_by && model.owned_by.trim()) return model.owned_by;
  if (model.id && model.id.includes('/')) return model.id.split('/')[0];
  return 'other';
}

/**
 * Convert persisted model config to NanoGPTModel format
 */
export function convertPersistedToNanoGPTModel(pm: any): NanoGPTModel {
  return {
    id: pm.id,
    object: 'model',
    created: 0,
    owned_by: pm.id.includes('/') ? pm.id.split('/')[0] : 'nano-gpt.com',
    name: pm.name,
    context_length: pm.contextWindow,
    max_output_tokens: pm.maxTokens,
    capabilities: {
      reasoning: pm.reasoning,
      vision: pm.input?.includes('image'),
    },
    pricing:
      pm.cost && (pm.cost.input > 0 || pm.cost.output > 0)
        ? {
            prompt: pm.cost.input,
            completion: pm.cost.output,
            currency: 'USD',
            unit: 'M',
          }
        : undefined,
  };
}

/**
 * Convert NanoGPTModel to provider model config format
 */
export function convertToProviderModel(m: NanoGPTModel) {
  return {
    id: m.id,
    name: m.name || m.id,
    reasoning: m.capabilities?.reasoning || false,
    input: m.capabilities?.vision
      ? (['text', 'image'] as ['text', 'image'])
      : (['text'] as ['text']),
    cost: m.pricing
      ? {
          input: m.pricing.prompt,
          output: m.pricing.completion,
          cacheRead: 0,
          cacheWrite: 0,
        }
      : { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: m.context_length || 128000,
    maxTokens: m.max_output_tokens || 4096,
  };
}

/**
 * Extract sub-providers from model IDs (format: provider/model-name)
 */
export function extractSubProviders(models: NanoGPTModel[]): string[] {
  const subProviders = new Set<string>();
  models.forEach((m) => {
    if (m.id.includes('/')) {
      const provider = m.id.split('/')[0];
      subProviders.add(provider);
    }
  });
  return Array.from(subProviders).sort();
}

/**
 * Create models.json config structure for nano-gpt provider
 */
export function createModelsJsonConfig(models: NanoGPTModel[]): any {
  return {
    baseUrl: `${NANOGPT_BASE_URL}/v1`,
    api: 'openai-completions',
    apiKey: 'NANOGPT_API_KEY',
    models: models.map((m) => ({
      id: m.id,
      name: m.name || m.id,
      reasoning: m.capabilities?.reasoning || false,
      input: m.capabilities?.vision ? ['text', 'image'] : ['text'],
      contextWindow: m.context_length || 128000,
      maxTokens: m.max_output_tokens || 4096,
      cost: m.pricing
        ? {
            input: m.pricing.prompt,
            output: m.pricing.completion,
            cacheRead: 0,
            cacheWrite: 0,
          }
        : { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    })),
  };
}

/**
 * Filter models by Others category (organization-owner, text-only)
 */
export function filterOthersModels(models: NanoGPTModel[]): NanoGPTModel[] {
  return models.filter((m) => {
    const label = getModelProviderLabel(m);
    const normalized = normalizeProviderName(label);
    const isOrgOwner =
      normalized.includes('organization') || normalized.includes('owner');
    const isTextOnly =
      !m.capabilities?.vision &&
      !m.capabilities?.audio &&
      !m.capabilities?.video;
    return isOrgOwner && isTextOnly;
  });
}

/**
 * Filter models by sub-provider
 */
export function filterBySubProvider(
  models: NanoGPTModel[],
  subProvider: string,
): NanoGPTModel[] {
  return models.filter(
    (m) =>
      m.id.startsWith(`${subProvider.toLowerCase()}/`) ||
      m.id.startsWith(`${subProvider}/`),
  );
}

/**
 * Calculate pagination info
 */
export function calculatePagination(totalItems: number, pageSize: number) {
  return {
    totalPages: Math.ceil(totalItems / pageSize),
    getPageItems: (page: number, items: any[]) => {
      const start = page * pageSize;
      const end = Math.min(start + pageSize, items.length);
      return items.slice(start, end);
    },
  };
}

/**
 * Build navigation options for pagination
 */
export function buildNavOptions(
  page: number,
  totalPages: number,
  includeBack: boolean = false,
): string[] {
  const options: string[] = [];
  if (includeBack) options.push('← Back to vendors');
  if (page > 0) options.push('← Previous page');
  if (page < totalPages - 1) options.push('Next page →');
  return options;
}

/**
 * Get unique providers from models and sort them
 */
export function getUniqueProviders(models: NanoGPTModel[]): string[] {
  return Array.from(
    new Set(models.map((m) => getModelProviderLabel(m))),
  ).sort();
}

/**
 * Build provider options for selection
 */
export function buildProviderOptions(providers: string[]): string[] {
  return [
    'All providers',
    ...providers.map((p) => p.charAt(0).toUpperCase() + p.slice(1)),
  ];
}

/**
 * Get capability options for filtering
 */
export function getCapabilityOptions(): string[] {
  return [
    'All capabilities',
    'Text only',
    'Vision/image capable',
    'Audio capable',
    'Video capable',
    'Function calling (Tools)',
    'Reasoning models',
  ];
}

/**
 * Filter models by selected capability option
 */
export function filterByCapabilityOption(
  models: NanoGPTModel[],
  option: string,
): NanoGPTModel[] {
  if (option.includes('Vision')) {
    return filterModelsByCapability(models, 'vision');
  } else if (option.includes('Audio')) {
    return filterModelsByCapability(models, 'audio');
  } else if (option.includes('Video')) {
    return filterModelsByCapability(models, 'video');
  } else if (option.includes('Function')) {
    return filterModelsByCapability(models, 'tool_calling');
  } else if (option.includes('Reasoning')) {
    return filterModelsByCapability(models, 'reasoning');
  }
  return models;
}

/**
 * Find model from selection text
 */
export function findModelFromSelection(
  selection: string,
  models: NanoGPTModel[],
): NanoGPTModel | undefined {
  return models.find(
    (m) => selection.includes(m.id) || selection.includes(m.name || ''),
  );
}

/**
 * Build confirmation message for selected models
 */
export function buildConfirmationMessage(
  models: NanoGPTModel[],
  count: number,
): string {
  const modelList = models.map((m) => `✓ ${m.name || m.id}`).join('\n  ');
  return `Modelos seleccionados (${count}):\n  ${modelList}`;
}

/**
 * Load persisted models from file system (pure logic)
 */
export function loadModelsFromFile(filePath: string): NanoGPTModel[] {
  try {
    if (!existsSync(filePath)) {
      return [];
    }

    const content = readFileSync(filePath, 'utf-8');
    const modelsConfig = JSON.parse(content);

    if (!modelsConfig.providers?.['nano-gpt.com']?.models) {
      return [];
    }

    return modelsConfig.providers['nano-gpt.com'].models.map((pm: any) =>
      convertPersistedToNanoGPTModel(pm),
    );
  } catch (error) {
    console.warn('Failed to load persisted models:', error);
    return [];
  }
}

/**
 * Persist models to file system (pure logic)
 */
export function persistModelsToFileSystem(
  filePath: string,
  dirPath: string,
  models: NanoGPTModel[],
): { success: boolean; error?: string } {
  try {
    // Ensure directory exists
    if (!existsSync(dirPath)) {
      mkdirSync(dirPath, { recursive: true });
    }

    // Read existing models.json or create new structure
    let modelsConfig: any = { providers: {} };
    if (existsSync(filePath)) {
      try {
        const content = readFileSync(filePath, 'utf-8');
        modelsConfig = JSON.parse(content);
      } catch (e) {
        console.warn('Failed to parse models.json, creating new file');
      }
    }

    // Ensure providers object exists
    if (!modelsConfig.providers) {
      modelsConfig.providers = {};
    }

    // Update nano-gpt provider with selected models
    modelsConfig.providers['nano-gpt.com'] = createModelsJsonConfig(models);

    // Write back to file
    writeFileSync(filePath, JSON.stringify(modelsConfig, null, 2), 'utf-8');
    return { success: true };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    console.error('Failed to persist models to models.json:', error);
    return { success: false, error: errorMsg };
  }
}

/**
 * Add models to selection (pure logic)
 */
export function addModelsToSelection(
  selectedModels: NanoGPTModel[],
  newModels: NanoGPTModel[],
): NanoGPTModel[] {
  const result = [...selectedModels];
  for (const model of newModels) {
    const exists = result.find((m) => m.id === model.id);
    if (!exists) {
      result.push(model);
    }
  }
  return result;
}

/**
 * Remove models from selection (pure logic)
 */
export function removeModelsFromSelection(
  selectedModels: NanoGPTModel[],
  modelsToRemove: NanoGPTModel[],
): NanoGPTModel[] {
  return selectedModels.filter(
    (selected) => !modelsToRemove.find((remove) => remove.id === selected.id),
  );
}

/**
 * Process vendor filter workflow logic (pure)
 */
export function processVendorFilter(
  models: NanoGPTModel[],
  selectedProvider: string,
): NanoGPTModel[] {
  if (selectedProvider.includes('All')) {
    return models;
  }
  return models.filter((m) => modelMatchesProvider(m, selectedProvider));
}

/**
 * Process capability filter workflow logic (pure)
 */
export function processCapabilityFilter(
  models: NanoGPTModel[],
  selectedCapability: string,
): NanoGPTModel[] {
  if (selectedCapability.includes('All')) {
    return models;
  }
  if (selectedCapability.includes('Vision')) {
    return filterModelsByCapability(models, 'vision');
  }
  if (selectedCapability.includes('Audio')) {
    return filterModelsByCapability(models, 'audio');
  }
  if (selectedCapability.includes('Video')) {
    return filterModelsByCapability(models, 'video');
  }
  if (selectedCapability.includes('Function')) {
    return filterModelsByCapability(models, 'tool_calling');
  }
  if (selectedCapability.includes('Reasoning')) {
    return filterModelsByCapability(models, 'reasoning');
  }
  if (selectedCapability.includes('Text only')) {
    return models.filter(
      (m) =>
        !m.capabilities?.vision &&
        !m.capabilities?.audio &&
        !m.capabilities?.video,
    );
  }
  return models;
}

/**
 * Build vendor menu options with finish option (pure logic)
 */
export function buildVendorMenuOptions(
  vendors: string[],
  selectedCount: number,
): string[] {
  const vendorOptions = vendors.map(
    (v) => v.charAt(0).toUpperCase() + v.slice(1),
  );

  const finishOption =
    selectedCount > 0
      ? `✓ Finish (${selectedCount} models selected)`
      : undefined;

  return ['Back', ...(finishOption ? [finishOption] : []), ...vendorOptions];
}

/**
 * Check if user wants to finish vendor selection (pure logic)
 */
export function isFinishSelection(selection: string): boolean {
  return selection.startsWith('✓ Finish');
}

/**
 * Check if user wants to go back (pure logic)
 */
export function isBackSelection(selection: string): boolean {
  return selection === 'Back' || !selection;
}

/**
 * Build model checkbox options (pure logic)
 */
export function buildModelCheckboxOptions(
  models: NanoGPTModel[],
  selectedModels: NanoGPTModel[],
  showPricing: boolean = false,
): string[] {
  return models.map((m) => {
    const isSelected = selectedModels.some((s) => s.id === m.id);
    return buildModelDisplayText(m, isSelected, showPricing);
  });
}

/**
 * Parse selected models from checkbox selection (pure logic)
 */
export function parseSelectedModelsFromCheckbox(
  selectedCheckboxes: string[],
  allModels: NanoGPTModel[],
): NanoGPTModel[] {
  return selectedCheckboxes
    .map((selection) => {
      // Extract model ID from checkbox display text
      const match = selection.match(/\[([ x✓])\]\s*([^\s]+)/);
      if (!match) return null;

      const modelId = match[2];
      return allModels.find((m) => m.id === modelId);
    })
    .filter((m): m is NanoGPTModel => m !== null);
}

/**
 * Check if vendor is "Others" (organization-owner) (pure logic)
 */
export function isOthersVendor(vendorName: string): boolean {
  const normalized = normalizeProviderName(vendorName);
  return normalized === 'others';
}

/**
 * Filter models for "Others" vendor (text-only organization-owner models) (pure logic)
 */
export function filterOthersVendorModels(
  models: NanoGPTModel[],
): NanoGPTModel[] {
  return models.filter((m) => {
    const label = getModelProviderLabel(m);
    const normalized = normalizeProviderName(label);
    const isOrgOwner =
      normalized.includes('organization') || normalized.includes('owner');
    // Only include text models (no vision, audio, video)
    const isTextOnly =
      !m.capabilities?.vision &&
      !m.capabilities?.audio &&
      !m.capabilities?.video;
    return isOrgOwner && isTextOnly;
  });
}

/**
 * Filter models for a specific vendor (pure logic)
 */
export function filterModelsForVendor(
  models: NanoGPTModel[],
  vendorName: string,
): NanoGPTModel[] {
  if (isOthersVendor(vendorName)) {
    return filterOthersVendorModels(models);
  }
  return models.filter((m) => modelMatchesProvider(m, vendorName));
}

/**
 * Build sub-provider pagination menu (pure logic)
 */
export function buildSubProviderPaginationMenu(
  subProviders: string[],
  page: number,
  pageSize: number,
): { options: string[]; hasMore: boolean } {
  const totalPages = Math.ceil(subProviders.length / pageSize);
  const start = page * pageSize;
  const end = start + pageSize;
  const pageItems = subProviders.slice(start, end);

  const navOptions = ['← Back to vendors'];
  if (page > 0) navOptions.push('← Previous page');
  if (page < totalPages - 1) navOptions.push('Next page →');

  const options = [...navOptions, ...pageItems];

  return {
    options,
    hasMore: page < totalPages - 1,
  };
}

/**
 * Parse pagination navigation action (pure logic)
 */
export function parsePaginationAction(
  selection: string,
): 'back' | 'prev' | 'next' | 'item' {
  if (!selection || selection === 'Back' || selection.includes('Back to'))
    return 'back';
  if (selection.includes('Previous')) return 'prev';
  if (selection.includes('Next')) return 'next';
  return 'item';
}

/**
 * Convert NanoGPTModel to Provider Registration Format (pure logic)
 * Subscription models (without pricing) will have cost 0 for input and output
 */
export function convertToProviderRegistrationModel(model: NanoGPTModel): {
  id: string;
  name: string;
  reasoning: boolean;
  input: ['text'] | ['text', 'image'];
  cost: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
  };
  contextWindow: number;
  maxTokens: number;
} {
  return {
    id: model.id,
    name: model.name || model.id,
    reasoning: model.capabilities?.reasoning || false,
    input: model.capabilities?.vision
      ? (['text', 'image'] as ['text', 'image'])
      : (['text'] as ['text']),
    // Subscription models don't have pricing, so cost is 0 for input and output
    cost: model.pricing
      ? {
          input: model.pricing.prompt,
          output: model.pricing.completion,
          cacheRead: 0,
          cacheWrite: 0,
        }
      : { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, // Subscription: free (included in plan)
    contextWindow: model.context_length || 128000,
    maxTokens: model.max_output_tokens || 4096,
  };
}

/**
 * Convert multiple models to provider registration format (pure logic)
 */
export function convertModelsToProviderRegistration(
  models: NanoGPTModel[],
): ReturnType<typeof convertToProviderRegistrationModel>[] {
  return models.map(convertToProviderRegistrationModel);
}

/**
 * Build model display text with checkbox and capabilities
 */
export function buildModelDisplayText(
  model: NanoGPTModel,
  isSelected: boolean,
  showPricing: boolean = false,
): string {
  const checkbox = isSelected ? '✓' : '□';
  const caps = [];
  if (model.capabilities?.vision) caps.push('[Vision]');
  if (model.capabilities?.tool_calling) caps.push('[Tools]');
  if (model.capabilities?.reasoning) caps.push('[Reasoning]');
  const capStr = caps.length > 0 ? caps.join(' ') : '[Text]';
  const context = model.context_length
    ? `${(model.context_length / 1000).toFixed(0)}K`
    : 'N/A';

  const pricingText =
    showPricing && model.pricing
      ? `$${model.pricing.prompt}/${model.pricing.completion} per M`
      : 'Free with subscription (2000 msg/day, 60K/month)';

  return `${checkbox} ${model.name || model.id}\n    ${capStr} | ${pricingText} | Context: ${context}`;
}

export default function (pi: ExtensionAPI) {
  // Get API key from environment
  const apiKey = process.env.NANOGPT_API_KEY;

  // Simple in-memory cache
  const cache = new Map<string, unknown>();

  // Store user-selected models that will be registered
  const selectedModels: NanoGPTModel[] = [];

  // Load previously selected models from models.json
  function loadPersistedModels(): void {
    const piAgentDir = join(homedir(), '.pi', 'agent');
    const modelsJsonPath = join(piAgentDir, 'models.json');
    const loaded = loadModelsFromFile(modelsJsonPath);

    // Add loaded models to selection
    for (const model of loaded) {
      if (!selectedModels.find((m) => m.id === model.id)) {
        selectedModels.push(model);
      }
    }
  }

  // Load persisted models at startup
  loadPersistedModels();

  // Register provider WITHOUT models initially
  pi.registerProvider('nano-gpt.com', {
    baseUrl: `${NANOGPT_BASE_URL}/v1`,
    apiKey: 'NANOGPT_API_KEY',
    api: 'openai-completions',
  });

  // Helper function to add selected models to provider's available models
  function addModelToProvider() {
    // Re-register provider with updated models list
    pi.registerProvider('nano-gpt.com', {
      baseUrl: `${NANOGPT_BASE_URL}/v1`,
      apiKey: 'NANOGPT_API_KEY',
      api: 'openai-completions',
      models: convertModelsToProviderRegistration(selectedModels),
    });
  }

  // Add models to selection and register them in provider
  function addModelsToSelectionInternal(models: NanoGPTModel[]): void {
    const updated = addModelsToSelection(selectedModels, models);
    // Update the array in place
    selectedModels.length = 0;
    selectedModels.push(...updated);
  }

  // Register selected models in the model registry for immediate availability
  function registerSelectedModels(ctx: any): void {
    ctx.modelRegistry.registerProvider('nano-gpt.com', {
      baseUrl: `${NANOGPT_BASE_URL}/v1`,
      apiKey: 'NANOGPT_API_KEY',
      api: 'openai-completions',
      models: convertModelsToProviderRegistration(selectedModels),
    });
  }

  // Persist selected models to ~/.pi/agent/models.json
  function persistModelsToFile(): void {
    const piAgentDir = join(homedir(), '.pi', 'agent');
    const modelsJsonPath = join(piAgentDir, 'models.json');

    const result = persistModelsToFileSystem(
      modelsJsonPath,
      piAgentDir,
      selectedModels,
    );

    if (!result.success) {
      console.error('Failed to persist models:', result.error);
    }
  }

  // Add model, register it in provider, and activate it immediately
  async function addAndActivateModel(
    ctx: any,
    model: NanoGPTModel,
  ): Promise<boolean> {
    addModelsToSelectionInternal([model]);
    registerSelectedModels(ctx);

    const registeredModel = ctx.modelRegistry.find('nano-gpt.com', model.id);
    if (!registeredModel) {
      ctx.ui.notify(`Model added. Use: /model nano-gpt.com/${model.id}`, 'info');
      return false;
    }

    const switched = await pi.setModel(registeredModel);
    if (switched) {
      ctx.ui.notify(`Model activo: ${model.id}`, 'success');
      return true;
    } else {
      ctx.ui.notify(`Model added. Use: /model nano-gpt.com/${model.id}`, 'info');
      return false;
    }
  }

  /**
   * Helper function to show model selection with provider and capability filters
   */
  async function showModelsWithFilter(
    ctx: any,
    models: NanoGPTModel[],
    titlePrefix: string,
    showPricing: boolean = true,
  ): Promise<void> {
    if (models.length === 0) {
      ctx.ui.notify('No models found.', 'info');
      return;
    }

    // Get unique providers using exported function
    const providers = getUniqueProviders(models);

    // Step 1: Ask for provider filter
    const providerOptions = buildProviderOptions(providers);

    const selectedProvider = await ctx.ui.select(
      `${titlePrefix} - Filter by provider`,
      providerOptions,
    );

    if (!selectedProvider) return;

    // Filter by provider using pure function
    const filteredByProvider = processVendorFilter(models, selectedProvider);

    if (filteredByProvider.length === 0) {
      ctx.ui.notify('No models found for this provider.', 'info');
      return;
    }

    // Step 2: Ask for capability filter
    const capabilityOptions = getCapabilityOptions();

    const selectedCapability = await ctx.ui.select(
      `${titlePrefix} - Filter by type`,
      capabilityOptions,
    );

    if (!selectedCapability) return;

    // Filter by capability using pure function
    const filteredModels = processCapabilityFilter(
      filteredByProvider,
      selectedCapability,
    );

    if (filteredModels.length === 0) {
      ctx.ui.notify('No models found with that capability.', 'info');
      return;
    }

    // Step 3: Show filtered models
    const items = filteredModels.map((m) =>
      formatModelForDisplay(m, showPricing),
    );

    const selected = await ctx.ui.select(
      `${titlePrefix} - ${filteredModels.length} models`,
      items,
    );

    if (selected && selected.trim()) {
      const model = findModelFromSelection(selected, filteredModels);
      if (model) {
        await addAndActivateModel(ctx, model);
      }
    }
  }

  // Register /subscription command - shows subscription vendors first with multi-select
  pi.registerCommand('subscription', {
    description: 'Show Nano-GPT subscription vendors (2000 msg/day, 60K/month)',
    handler: async (_args, ctx) => {
      if (!apiKey) {
        ctx.ui.notify(
          'NANOGPT_API_KEY not set. Please set it to view subscription models.',
          'error',
        );
        return;
      }

      ctx.ui.notify('Fetching subscription vendors...', 'info');

      try {
        // Get all subscription models first
        let allModels = cache.get('subscription') as NanoGPTModel[] | undefined;
        if (!allModels) {
          allModels = await fetchNanoGPTModels(
            apiKey,
            '/api/subscription/v1/models',
          );
          cache.set('subscription', allModels);
        }

        // Extract vendors directly from subscription models
        let vendors = cache.get('subscription-vendors') as string[] | undefined;
        if (!vendors || vendors.length === 0) {
          vendors = extractVendorsFromModels(allModels);
          cache.set('subscription-vendors', vendors);
        }

        if (vendors.length === 0) {
          ctx.ui.notify('No subscription vendors found.', 'info');
          return;
        }

        // Track selected models in this session
        const sessionSelectedModels: NanoGPTModel[] = [];

        // Navigation loop: vendor -> models -> back to vendor
        let continueNavigation = true;
        while (continueNavigation) {
          // Show vendor list with Finish option if models are selected using pure function
          const vendorMenuOptions = buildVendorMenuOptions(
            vendors,
            sessionSelectedModels.length,
          );

          const selectedVendor = await ctx.ui.select(
            'Subscription Vendors - Select provider',
            vendorMenuOptions,
          );

          if (!selectedVendor || isBackSelection(selectedVendor)) {
            continueNavigation = false;
            break;
          }

          if (isFinishSelection(selectedVendor)) {
            continueNavigation = false;
            break;
          }

          // Filter models for selected vendor using pure function
          let vendorModels = filterModelsForVendor(allModels, selectedVendor);

          if (vendorModels.length === 0) {
            ctx.ui.notify(`No models found for ${selectedVendor}.`, 'info');
            continue;
          }

          // If Others, show sub-provider menu with pagination
          let shouldContinueToModels = true;
          if (isOthersVendor(selectedVendor)) {
            // Extract sub-providers from model IDs (format: provider/model-name)
            const subProviderList = extractSubProviders(vendorModels);

            if (subProviderList.length > 1) {
              // Pagination for sub-providers
              const pageSize = 20;
              let page = 0;
              const totalPages = Math.ceil(subProviderList.length / pageSize);
              let selectedSubProvider: string | undefined;

              while (!selectedSubProvider) {
                const start = page * pageSize;
                const end = Math.min(start + pageSize, subProviderList.length);
                const pageItems = subProviderList.slice(start, end);

                const subProviderOptions = pageItems.map(
                  (sp) => sp.charAt(0).toUpperCase() + sp.slice(1),
                );

                const navOptions = [];
                navOptions.push('← Back to vendors');
                if (page > 0) navOptions.push('← Previous page');
                if (page < totalPages - 1) navOptions.push('Next page →');

                const allOptions = [...navOptions, ...subProviderOptions];

                const selection = await ctx.ui.select(
                  `${selectedVendor} - Providers (page ${page + 1}/${totalPages})`,
                  allOptions,
                );

                if (!selection || selection === '← Back to vendors') {
                  shouldContinueToModels = false;
                  break;
                }

                if (selection === '← Previous page') {
                  page--;
                  continue;
                }

                if (selection === 'Next page →') {
                  page++;
                  continue;
                }

                selectedSubProvider = selection;
              }

              if (!selectedSubProvider) {
                shouldContinueToModels = false;
              } else {
                // Filter models by sub-provider
                const subProviderModels = vendorModels.filter(
                  (m) =>
                    m.id.startsWith(`${selectedSubProvider.toLowerCase()}/`) ||
                    m.id.startsWith(`${selectedSubProvider}/`),
                );

                if (subProviderModels.length === 0) {
                  ctx.ui.notify(
                    `No models found for ${selectedSubProvider}.`,
                    'info',
                  );
                  shouldContinueToModels = false;
                } else {
                  // Replace vendorModels with filtered sub-provider models
                  vendorModels = subProviderModels;
                }
              }
            }
          }

          // Skip model selection if user went back
          if (!shouldContinueToModels) {
            continue;
          }

          // Model selection loop with multi-select support
          let inModelSelection = true;
          // Initialize with already selected models from this vendor (both persisted and in current session)
          const vendorSelectedModels: Set<string> = new Set(
            vendorModels
              .filter(
                (m) =>
                  selectedModels.some((sm) => sm.id === m.id) ||
                  sessionSelectedModels.some((sm) => sm.id === m.id),
              )
              .map((m) => m.id),
          );

          while (inModelSelection) {
            // Build model display items with checkbox and create a map for exact matching
            const itemToModelMap = new Map<string, NanoGPTModel>();
            const items = vendorModels.map((m) => {
              const isSelected = vendorSelectedModels.has(m.id);
              const displayText = buildModelDisplayText(m, isSelected, false);
              itemToModelMap.set(displayText, m);
              return displayText;
            });

            const doneOption =
              vendorSelectedModels.size > 0
                ? `→ Done (${vendorSelectedModels.size} selected)`
                : undefined;

            const options = [
              '← Back to vendors',
              ...(doneOption ? [doneOption] : []),
              ...items,
            ];

            const selection = await ctx.ui.select(
              `${vendorModels[0]?.id.split('/')[0] || selectedVendor} - ${vendorModels.length} models (multi-select)`,
              options,
            );

            if (!selection) {
              inModelSelection = false;
              continueNavigation = false;
              break;
            }

            if (selection === '← Back to vendors') {
              inModelSelection = false;
              break;
            }

            if (selection.startsWith('→ Done')) {
              // Finalize selection for this vendor and return to vendor menu
              const modelsToAdd = vendorModels.filter((m) =>
                vendorSelectedModels.has(m.id),
              );

              // Add models avoiding duplicates
              for (const model of modelsToAdd) {
                if (!sessionSelectedModels.some((sm) => sm.id === model.id)) {
                  sessionSelectedModels.push(model);
                }
              }

              inModelSelection = false;
              // Don't set continueNavigation = false, allow user to select from other vendors
              break;
            }

            // Toggle model selection - use exact match from map
            const model = itemToModelMap.get(selection);

            if (model) {
              if (vendorSelectedModels.has(model.id)) {
                vendorSelectedModels.delete(model.id);
              } else {
                vendorSelectedModels.add(model.id);
              }
            }
          }
        }

        // Register and activate selected models
        if (sessionSelectedModels.length > 0) {
          addModelsToSelectionInternal(sessionSelectedModels);
          registerSelectedModels(ctx);
          persistModelsToFile();

          // Show confirmation message
          const modelList = sessionSelectedModels
            .map((m) => `✓ ${m.name || m.id}`)
            .join('\n  ');
          ctx.ui.notify(
            `Modelos seleccionados (${sessionSelectedModels.length}):\n  ${modelList}`,
            'info',
          );

          // Activate the first selected model
          const firstModel = sessionSelectedModels[0];
          const registeredModel = ctx.modelRegistry.find(
            'nano-gpt',
            firstModel.id,
          );
          if (registeredModel) {
            await pi.setModel(registeredModel);
          }
        }
      } catch (error) {
        ctx.ui.notify(
          `Error: ${error instanceof Error ? error.message : String(error)}`,
          'error',
        );
      }
    },
  });

  // Register /paid command - shows pay-as-you-go models
  pi.registerCommand('paid', {
    description: 'Show Nano-GPT pay-as-you-go models',
    handler: async (_args, ctx) => {
      if (!apiKey) {
        ctx.ui.notify(
          'NANOGPT_API_KEY not set. Please set it to view paid models.',
          'error',
        );
        return;
      }

      ctx.ui.notify('Fetching pay-as-you-go models...', 'info');

      try {
        // Check cache first
        let models = cache.get('paid') as NanoGPTModel[] | undefined;
        if (!models) {
          models = await fetchNanoGPTModels(apiKey, '/api/paid/v1/models');
          cache.set('paid', models);
        }

        await showModelsWithFilter(ctx, models, 'Pay-as-you-go Models', true);
      } catch (error) {
        ctx.ui.notify(
          `Error: ${error instanceof Error ? error.message : String(error)}`,
          'error',
        );
      }
    },
  });

  // Register /all command - shows all available models (subscription + paid)
  pi.registerCommand('all', {
    description: 'Show all available Nano-GPT models',
    handler: async (_args, ctx) => {
      if (!apiKey) {
        ctx.ui.notify(
          'NANOGPT_API_KEY not set. Please set it to view models.',
          'error',
        );
        return;
      }

      ctx.ui.notify('Fetching all models...', 'info');

      try {
        // Check cache first
        let subModels = cache.get('subscription') as NanoGPTModel[] | undefined;
        let paidModels = cache.get('paid') as NanoGPTModel[] | undefined;

        if (!subModels || !paidModels) {
          [subModels, paidModels] = await Promise.all([
            fetchNanoGPTModels(apiKey, '/api/subscription/v1/models'),
            fetchNanoGPTModels(apiKey, '/api/paid/v1/models'),
          ]);
          cache.set('subscription', subModels);
          cache.set('paid', paidModels);
        }

        // Combine and mark subscription models
        const allModels: NanoGPTModelWithSubscription[] = [
          ...subModels.map((m) => ({ ...m, isSubscription: true })),
          ...paidModels.map((m) => ({ ...m, isSubscription: false })),
        ];

        // Get unique providers
        const providers = Array.from(
          new Set(allModels.map((m) => getModelProviderLabel(m))),
        ).sort();

        // Step 1: Provider filter
        const providerOptions = [
          'All providers',
          ...providers.map((p) => p.charAt(0).toUpperCase() + p.slice(1)),
        ];
        const selectedProvider = await ctx.ui.select(
          'All Models - Filter by provider',
          providerOptions,
        );

        if (!selectedProvider) return;

        let filteredByProvider = allModels;
        if (!selectedProvider.includes('All')) {
          filteredByProvider = allModels.filter((m) =>
            modelMatchesProvider(m, selectedProvider),
          );
        }

        if (filteredByProvider.length === 0) {
          ctx.ui.notify('No models found for this provider.', 'info');
          return;
        }

        // Step 2: Capability filter
        const capabilityOptions = [
          'All capabilities',
          'Text only',
          'Vision/image capable',
          'Audio capable',
          'Video capable',
          'Function calling (Tools)',
          'Reasoning models',
        ];
        const selectedCapability = await ctx.ui.select(
          'All Models - Filter by type',
          capabilityOptions,
        );

        if (!selectedCapability) return;

        let filteredModels = filteredByProvider;
        if (selectedCapability.includes('Vision')) {
          filteredModels = filterModelsByCapability(
            filteredByProvider,
            'vision',
          );
        } else if (selectedCapability.includes('Audio')) {
          filteredModels = filterModelsByCapability(
            filteredByProvider,
            'audio',
          );
        } else if (selectedCapability.includes('Video')) {
          filteredModels = filterModelsByCapability(
            filteredByProvider,
            'video',
          );
        } else if (selectedCapability.includes('Function')) {
          filteredModels = filterModelsByCapability(
            filteredByProvider,
            'tool_calling',
          );
        } else if (selectedCapability.includes('Reasoning')) {
          filteredModels = filterModelsByCapability(
            filteredByProvider,
            'reasoning',
          );
        }

        if (filteredModels.length === 0) {
          ctx.ui.notify('No models found with that capability.', 'info');
          return;
        }

        // Step 3: Show models with subscription status
        const items = filteredModels.map((m) =>
          formatModelForDisplay(m, !m.isSubscription),
        );
        const selected = await ctx.ui.select(
          `All Models - ${filteredModels.length} models`,
          items,
        );

        if (selected && selected.trim()) {
          const model = filteredModels.find(
            (m) => selected.includes(m.id) || selected.includes(m.name || ''),
          );
          if (model) {
            await addAndActivateModel(ctx, model);
          }
        }
      } catch (error) {
        ctx.ui.notify(
          `Error: ${error instanceof Error ? error.message : String(error)}`,
          'error',
        );
      }
    },
  });
}
