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
 * Fetch subscription vendors from explore API
 */
async function fetchSubscriptionVendors(apiKey: string): Promise<Set<string>> {
  const url = `${NANOGPT_BASE_URL}/api/explore/text-models?sort=newest&limit=100&offset=0&subscription_only=true`;

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'x-api-key': apiKey,
    },
  });

  if (!response.ok) {
    return new Set(); // Return empty set on error
  }

  const data = (await response.json()) as NanoGPTExploreResponse;
  const vendors = new Set(data.data.map((m) => m.provider));
  return vendors;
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
 * Fetch subscription models and filter by subscription vendors
 */
async function fetchSubscriptionModels(
  apiKey: string,
): Promise<NanoGPTModel[]> {
  const [vendors, allModels] = await Promise.all([
    fetchSubscriptionVendors(apiKey),
    fetchNanoGPTModels(apiKey, '/api/subscription/v1/models'),
  ]);

  // Filter models by subscription vendors
  return allModels.filter((m) => vendors.has(m.owned_by));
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

  // Add model, register it in provider, and activate it immediately
  async function addAndActivateModel(
    ctx: any,
    model: NanoGPTModel,
  ): Promise<void> {
    const exists = selectedModels.find((m) => m.id === model.id);
    if (!exists) {
      selectedModels.push(model);
    }

    // Register directly in the model registry for immediate availability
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

    const registeredModel = ctx.modelRegistry.find('nano-gpt', model.id);
    if (!registeredModel) {
      ctx.ui.notify(`Model added. Use: /model nano-gpt/${model.id}`, 'info');
      return;
    }

    const switched = await pi.setModel(registeredModel);
    if (switched) {
      ctx.ui.notify(`Model activo: ${model.id}`, 'success');
    } else {
      ctx.ui.notify(`Model added. Use: /model nano-gpt/${model.id}`, 'info');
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

  // Register /subscription command - shows subscription vendors first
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

        // Check cache first - cache vendors as array, not Set
        let vendors = cache.get('subscription-vendors') as string[] | undefined;
        if (!vendors || vendors.length === 0) {
          const exploreData = await fetchSubscriptionVendors(apiKey);
          vendors = Array.from(exploreData).sort();
          cache.set('subscription-vendors', vendors);
        }

        const modelProviders = Array.from(
          new Set(allModels.map((m) => getModelProviderLabel(m))),
        ).sort();

        // Prefer explore vendors, but keep only those that actually map to models.
        const matchedExploreVendors = (vendors || []).filter((v) =>
          allModels.some((m) => modelMatchesProvider(m, v)),
        );

        const effectiveVendors =
          matchedExploreVendors.length > 0
            ? matchedExploreVendors
            : modelProviders;

        if (effectiveVendors.length === 0) {
          ctx.ui.notify('No subscription vendors found.', 'info');
          return;
        }

        // Show vendor list
        const vendorOptions = effectiveVendors.map(
          (v) => v.charAt(0).toUpperCase() + v.slice(1),
        );

        const selectedVendor = await ctx.ui.select(
          'Subscription Vendors - Select provider',
          ['Back', ...vendorOptions],
        );

        if (!selectedVendor) return;

        // Handle "Back" option
        if (selectedVendor === 'Back') {
          ctx.ui.notify('Returning to main menu.', 'info');
          return;
        }

        // Fetch models for this vendor
        ctx.ui.notify(`Fetching ${selectedVendor} models...`, 'info');

        // Debug: log owned_by values
        console.log(
          'All models owned_by:',
          allModels.map((m) => m.owned_by),
        );
        console.log(
          'Selected vendor (lowercase):',
          selectedVendor.toLowerCase(),
        );

        // Filter by selected vendor
        const vendorModels = allModels.filter((m) =>
          modelMatchesProvider(m, selectedVendor),
        );

        console.log('Filtered models count:', vendorModels.length);

        if (vendorModels.length === 0) {
          ctx.ui.notify(`No models found for ${selectedVendor}.`, 'info');
          return;
        }

        // Show models with capabilities
        const items = vendorModels.map((m) => {
          const caps = [];
          if (m.capabilities?.vision) caps.push('[Vision]');
          if (m.capabilities?.tool_calling) caps.push('[Tools]');
          if (m.capabilities?.reasoning) caps.push('[Reasoning]');
          const capStr = caps.length > 0 ? caps.join(' ') : '[Text]';
          const context = m.context_length
            ? `${(m.context_length / 1000).toFixed(0)}K`
            : 'N/A';
          return `${m.name || m.id}\n    ${capStr} | Subscription (2000 msg/day, 60K/month) | Context: ${context}`;
        });

        const selectedModel = await ctx.ui.select(
          `${selectedVendor} - ${vendorModels.length} models`,
          ['← Back to vendors', ...items],
        );

        // Handle "Back" option
        if (selectedModel === '← Back to vendors') {
          // Return to vendor selection by recursively calling the handler
          // This will re-show the vendor list
          ctx.ui.notify('Returning to vendor list...', 'info');

          // Re-fetch vendors and show selection again
          const vendorOptions = effectiveVendors.map((v) => {
            return v.charAt(0).toUpperCase() + v.slice(1);
          });

          const backToVendor = await ctx.ui.select(
            'Subscription Vendors - Select provider',
            ['Back', ...vendorOptions],
          );

          if (!backToVendor || backToVendor === 'Back') {
            ctx.ui.notify('Returning to main menu.', 'info');
            return;
          }

          // Process the new vendor selection (copy-paste logic)
          ctx.ui.notify(`Fetching ${backToVendor} models...`, 'info');

          const anotherVendorModels = allModels.filter((m) =>
            modelMatchesProvider(m, backToVendor),
          );

          if (anotherVendorModels.length === 0) {
            ctx.ui.notify(`No models found for ${backToVendor}.`, 'info');
            return;
          }

          const anotherItems = anotherVendorModels.map((m) => {
            const caps = [];
            if (m.capabilities?.vision) caps.push('[Vision]');
            if (m.capabilities?.tool_calling) caps.push('[Tools]');
            if (m.capabilities?.reasoning) caps.push('[Reasoning]');
            const capStr = caps.length > 0 ? caps.join(' ') : '[Text]';
            const context = m.context_length
              ? `${(m.context_length / 1000).toFixed(0)}K`
              : 'N/A';
            return `${m.name || m.id}\n    ${capStr} | Subscription (2000 msg/day, 60K/month) | Context: ${context}`;
          });

          const anotherSelectedModel = await ctx.ui.select(
            `${backToVendor} - ${anotherVendorModels.length} models`,
            ['← Back to vendors', ...anotherItems],
          );

          if (
            anotherSelectedModel &&
            anotherSelectedModel.trim() &&
            anotherSelectedModel !== '← Back to vendors'
          ) {
            const model = anotherVendorModels.find((m) =>
              anotherSelectedModel.includes(m.id) ||
              anotherSelectedModel.includes(m.name || ''),
            );
            if (model) {
              await addAndActivateModel(ctx, model);
            }
          }
          return;
        }

        if (selectedModel && selectedModel.trim()) {
          const model = vendorModels.find(
            (m) =>
              selectedModel.includes(m.id) ||
              selectedModel.includes(m.name || ''),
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
