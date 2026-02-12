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
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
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
interface NanoGPTModel {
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
function extractVendorsFromModels(models: NanoGPTModel[]): string[] {
  const vendorSet = new Set<string>();
  
  for (const model of models) {
    let label = getModelProviderLabel(model);
    if (label && label !== 'other') {
      // Rename organization-owner to Others
      if (label.toLowerCase().includes('organization') || label.toLowerCase().includes('owner')) {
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
async function fetchNanoGPTModels(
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
function getCapabilityText(model: NanoGPTModel): string {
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
function formatModelForDisplay(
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
    pricingText = 'Subscription (2000 msg/day, 60K/month)';
  } else {
    pricingText = 'Free';
  }

  return `${model.name || model.id}
    ${capabilities} | ${pricingText} | Context: ${context}`;
}

/**
 * Filter models by capability type
 */
function filterModelsByCapability(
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
function normalizeProviderName(value: string | undefined | null): string {
  return (value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Extract possible provider keys from a model.
 * Some endpoints use `owned_by`, others can be inferred from `id` prefix (provider/model).
 */
function getModelProviderKeys(model: NanoGPTModel): string[] {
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
function modelMatchesProvider(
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
function getModelProviderLabel(model: NanoGPTModel): string {
  if (model.owned_by && model.owned_by.trim()) return model.owned_by;
  if (model.id && model.id.includes('/')) return model.id.split('/')[0];
  return 'other';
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
    try {
      const piAgentDir = join(homedir(), '.pi', 'agent');
      const modelsJsonPath = join(piAgentDir, 'models.json');

      if (existsSync(modelsJsonPath)) {
        const content = readFileSync(modelsJsonPath, 'utf-8');
        const modelsConfig = JSON.parse(content);

        if (modelsConfig.providers?.['nano-gpt']?.models) {
          const persistedModels = modelsConfig.providers['nano-gpt'].models;
          
          // Convert persisted models to NanoGPTModel format
          for (const pm of persistedModels) {
            const model: NanoGPTModel = {
              id: pm.id,
              object: 'model',
              created: 0,
              owned_by: pm.id.includes('/') ? pm.id.split('/')[0] : 'nano-gpt',
              name: pm.name,
              context_length: pm.contextWindow,
              max_output_tokens: pm.maxTokens,
              capabilities: {
                reasoning: pm.reasoning,
                vision: pm.input?.includes('image'),
              },
              pricing: pm.cost && (pm.cost.input > 0 || pm.cost.output > 0)
                ? {
                    prompt: pm.cost.input,
                    completion: pm.cost.output,
                    currency: 'USD',
                    unit: 'M',
                  }
                : undefined,
            };
            
            // Only add if not already in selectedModels
            if (!selectedModels.find((m) => m.id === pm.id)) {
              selectedModels.push(model);
            }
          }
        }
      }
    } catch (error) {
      console.warn('Failed to load persisted models:', error);
    }
  }

  // Load persisted models at startup
  loadPersistedModels();

  // Register provider WITHOUT models initially
  pi.registerProvider('nano-gpt', {
    baseUrl: `${NANOGPT_BASE_URL}/v1`,
    apiKey: 'NANOGPT_API_KEY',
    api: 'openai-completions',
  });

  // Helper function to add selected models to provider's available models
  function addModelToProvider() {
    // Re-register provider with updated models list
    pi.registerProvider('nano-gpt', {
      baseUrl: `${NANOGPT_BASE_URL}/v1`,
      apiKey: 'NANOGPT_API_KEY',
      api: 'openai-completions',
      models: selectedModels.map((m) => ({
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
      })),
    });
  }

  // Add models to selection and register them in provider
  function addModelsToSelection(models: NanoGPTModel[]): void {
    for (const model of models) {
      const exists = selectedModels.find((m) => m.id === model.id);
      if (!exists) {
        selectedModels.push(model);
      }
    }
  }

  // Register selected models in the model registry for immediate availability
  function registerSelectedModels(ctx: any): void {
    ctx.modelRegistry.registerProvider('nano-gpt', {
      baseUrl: `${NANOGPT_BASE_URL}/v1`,
      apiKey: 'NANOGPT_API_KEY',
      api: 'openai-completions',
      models: selectedModels.map((m) => ({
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
      })),
    });
  }

  // Persist selected models to ~/.pi/agent/models.json
  function persistModelsToFile(): void {
    try {
      const piAgentDir = join(homedir(), '.pi', 'agent');
      const modelsJsonPath = join(piAgentDir, 'models.json');

      // Ensure directory exists
      if (!existsSync(piAgentDir)) {
        mkdirSync(piAgentDir, { recursive: true });
      }

      // Read existing models.json or create new structure
      let modelsConfig: any = { providers: {} };
      if (existsSync(modelsJsonPath)) {
        try {
          const content = readFileSync(modelsJsonPath, 'utf-8');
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
      modelsConfig.providers['nano-gpt'] = {
        baseUrl: `${NANOGPT_BASE_URL}/v1`,
        api: 'openai-completions',
        apiKey: 'NANOGPT_API_KEY',
        models: selectedModels.map((m) => ({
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

      // Write back to file
      writeFileSync(modelsJsonPath, JSON.stringify(modelsConfig, null, 2), 'utf-8');
    } catch (error) {
      console.error('Failed to persist models to models.json:', error);
    }
  }

  // Add model, register it in provider, and activate it immediately
  async function addAndActivateModel(
    ctx: any,
    model: NanoGPTModel,
  ): Promise<boolean> {
    addModelsToSelection([model]);
    registerSelectedModels(ctx);

    const registeredModel = ctx.modelRegistry.find('nano-gpt', model.id);
    if (!registeredModel) {
      ctx.ui.notify(`Model added. Use: /model nano-gpt/${model.id}`, 'info');
      return false;
    }

    const switched = await pi.setModel(registeredModel);
    if (switched) {
      ctx.ui.notify(`Model activo: ${model.id}`, 'success');
      return true;
    } else {
      ctx.ui.notify(`Model added. Use: /model nano-gpt/${model.id}`, 'info');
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

    // Get unique providers
    const providers = Array.from(
      new Set(models.map((m) => getModelProviderLabel(m))),
    ).sort();

    // Step 1: Ask for provider filter
    const providerOptions = [
      'All providers',
      ...providers.map((p) => p.charAt(0).toUpperCase() + p.slice(1)),
    ];

    const selectedProvider = await ctx.ui.select(
      `${titlePrefix} - Filter by provider`,
      providerOptions,
    );

    if (!selectedProvider) return;

    // Filter by provider
    let filteredByProvider = models;
    if (!selectedProvider.includes('All')) {
      filteredByProvider = models.filter((m) =>
        modelMatchesProvider(m, selectedProvider),
      );
    }

    if (filteredByProvider.length === 0) {
      ctx.ui.notify('No models found for this provider.', 'info');
      return;
    }

    // Step 2: Ask for capability filter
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
      `${titlePrefix} - Filter by type`,
      capabilityOptions,
    );

    if (!selectedCapability) return;

    // Filter by capability
    let filteredModels = filteredByProvider;
    if (selectedCapability.includes('Vision')) {
      filteredModels = filterModelsByCapability(filteredByProvider, 'vision');
    } else if (selectedCapability.includes('Audio')) {
      filteredModels = filterModelsByCapability(filteredByProvider, 'audio');
    } else if (selectedCapability.includes('Video')) {
      filteredModels = filterModelsByCapability(filteredByProvider, 'video');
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

    // Step 3: Show filtered models
    const items = filteredModels.map((m) =>
      formatModelForDisplay(m, showPricing),
    );

    const selected = await ctx.ui.select(
      `${titlePrefix} - ${filteredModels.length} models`,
      items,
    );

    if (selected && selected.trim()) {
      const model = filteredModels.find((m) => 
        selected.includes(m.id) || 
        selected.includes(m.name || '')
      );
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
          // Show vendor list with Finish option if models are selected
          const vendorOptions = vendors.map(
            (v) => v.charAt(0).toUpperCase() + v.slice(1),
          );

          const finishOption = sessionSelectedModels.length > 0 
            ? `✓ Finish (${sessionSelectedModels.length} models selected)`
            : undefined;

          const vendorMenuOptions = [
            'Back',
            ...(finishOption ? [finishOption] : []),
            ...vendorOptions,
          ];

          const selectedVendor = await ctx.ui.select(
            'Subscription Vendors - Select provider',
            vendorMenuOptions,
          );

          if (!selectedVendor || selectedVendor === 'Back') {
            continueNavigation = false;
            break;
          }

          if (selectedVendor.startsWith('✓ Finish')) {
            continueNavigation = false;
            break;
          }

          // Check if this is Others (formerly organization-owner)
          const normalizedVendor = normalizeProviderName(selectedVendor);
          const isOthers = normalizedVendor === 'others';

          // Filter models for selected vendor
          let vendorModels: NanoGPTModel[];
          if (isOthers) {
            // For "Others", find text-only models with organization-owner or similar
            vendorModels = allModels.filter((m) => {
              const label = getModelProviderLabel(m);
              const normalized = normalizeProviderName(label);
              const isOrgOwner = normalized.includes('organization') || normalized.includes('owner');
              // Only include text models (no vision, audio, video)
              const isTextOnly = !m.capabilities?.vision && !m.capabilities?.audio && !m.capabilities?.video;
              return isOrgOwner && isTextOnly;
            });
          } else {
            vendorModels = allModels.filter((m) =>
              modelMatchesProvider(m, selectedVendor),
            );
          }

          if (vendorModels.length === 0) {
            ctx.ui.notify(`No models found for ${selectedVendor}.`, 'info');
            continue;
          }

          // If Others, show sub-provider menu with pagination
          let shouldContinueToModels = true;
          if (isOthers) {
            // Extract sub-providers from model IDs (format: provider/model-name)
            const subProviders = new Set<string>();
            vendorModels.forEach((m) => {
              if (m.id.includes('/')) {
                const provider = m.id.split('/')[0];
                subProviders.add(provider);
              }
            });

            const subProviderList = Array.from(subProviders).sort();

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
                const subProviderModels = vendorModels.filter((m) =>
                  m.id.startsWith(`${selectedSubProvider.toLowerCase()}/`) ||
                  m.id.startsWith(`${selectedSubProvider}/`),
                );

                if (subProviderModels.length === 0) {
                  ctx.ui.notify(`No models found for ${selectedSubProvider}.`, 'info');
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
          // Initialize with already selected models from this vendor
          const vendorSelectedModels: Set<string> = new Set(
            vendorModels
              .filter((m) => selectedModels.some((sm) => sm.id === m.id))
              .map((m) => m.id)
          );

          while (inModelSelection) {
            // Build model display items with checkbox and create a map for exact matching
            const itemToModelMap = new Map<string, NanoGPTModel>();
            const items = vendorModels.map((m) => {
              const isSelected = vendorSelectedModels.has(m.id);
              const checkbox = isSelected ? '✓' : '□';
              const caps = [];
              if (m.capabilities?.vision) caps.push('[Vision]');
              if (m.capabilities?.tool_calling) caps.push('[Tools]');
              if (m.capabilities?.reasoning) caps.push('[Reasoning]');
              const capStr = caps.length > 0 ? caps.join(' ') : '[Text]';
              const context = m.context_length
                ? `${(m.context_length / 1000).toFixed(0)}K`
                : 'N/A';
              const displayText = `${checkbox} ${m.name || m.id}\n    ${capStr} | Subscription (2000 msg/day, 60K/month) | Context: ${context}`;
              itemToModelMap.set(displayText, m);
              return displayText;
            });

            const doneOption =
              vendorSelectedModels.size > 0
                ? `→ Done (${vendorSelectedModels.size} selected)`
                : undefined;

            const options = ['← Back to vendors', ...(doneOption ? [doneOption] : []), ...items];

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
              sessionSelectedModels.push(...modelsToAdd);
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
          addModelsToSelection(sessionSelectedModels);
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
          const registeredModel = ctx.modelRegistry.find('nano-gpt', firstModel.id);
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
          const model = filteredModels.find((m) => 
            selected.includes(m.id) || 
            selected.includes(m.name || '')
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
