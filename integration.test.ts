// Large business logic functions for testing
import { describe, expect, it } from 'vitest';
import {
  buildConfirmationMessage,
  buildModelDisplayText,
  buildNavOptions,
  buildProviderOptions,
  calculatePagination,
  convertPersistedToNanoGPTModel,
  convertToProviderModel,
  createModelsJsonConfig,
  extractSubProviders,
  extractVendorsFromModels,
  filterByCapabilityOption,
  filterBySubProvider,
  filterModelsByCapability,
  filterOthersModels,
  formatModelForDisplay,
  getCapabilityOptions,
  getCapabilityText,
  getModelProviderKeys,
  getModelProviderLabel,
  getUniqueProviders,
  modelMatchesProvider,
  normalizeProviderName,
  type NanoGPTModel,
} from './index';

describe('Integration Tests - Business Logic Workflows', () => {
  describe('Complete Model Selection Workflow', () => {
    const mockModels: NanoGPTModel[] = [
      {
        id: 'openai/gpt-4',
        object: 'model',
        created: 0,
        owned_by: 'openai',
        name: 'GPT-4',
        context_length: 128000,
        max_output_tokens: 4096,
        capabilities: { vision: true, tool_calling: true, reasoning: true },
        pricing: { prompt: 0.03, completion: 0.06, currency: 'USD', unit: 'M' },
      },
      {
        id: 'anthropic/claude-3',
        object: 'model',
        created: 0,
        owned_by: 'anthropic',
        name: 'Claude 3',
        context_length: 200000,
        max_output_tokens: 4096,
        capabilities: { tool_calling: true, reasoning: true },
        pricing: {
          prompt: 0.015,
          completion: 0.075,
          currency: 'USD',
          unit: 'M',
        },
      },
      {
        id: 'moonshot/kimi-k2',
        object: 'model',
        created: 0,
        owned_by: 'moonshotai',
        name: 'Kimi K2',
        context_length: 64000,
        max_output_tokens: 2048,
      },
      {
        id: 'organization-owner/text-model',
        object: 'model',
        created: 0,
        owned_by: 'organization-owner',
        name: 'Org Text Model',
        context_length: 8000,
      },
    ];

    it('should complete full provider filtering workflow', () => {
      // Step 1: Get unique providers
      const providers = getUniqueProviders(mockModels);
      expect(providers.length).toBeGreaterThan(2);
      expect(providers).toContain('openai');
      expect(providers).toContain('anthropic');

      // Step 2: Build provider options
      const options = buildProviderOptions(providers);
      expect(options[0]).toBe('All providers');
      expect(options.length).toBe(providers.length + 1);

      // Step 3: Filter by selected provider
      const filtered = mockModels.filter((m) =>
        modelMatchesProvider(m, 'openai'),
      );
      expect(filtered).toHaveLength(1);
      expect(filtered[0].id).toBe('openai/gpt-4');
    });

    it('should complete full capability filtering workflow', () => {
      // Step 1: Get capability options
      const capOptions = getCapabilityOptions();
      expect(capOptions).toHaveLength(7);

      // Step 2: Filter by vision capability
      const visionModels = filterByCapabilityOption(
        mockModels,
        'Vision/image capable',
      );
      expect(visionModels).toHaveLength(1);
      expect(visionModels[0].capabilities?.vision).toBe(true);

      // Step 3: Filter by tools capability
      const toolModels = filterByCapabilityOption(
        mockModels,
        'Function calling (Tools)',
      );
      expect(toolModels).toHaveLength(2);
    });

    it('should complete model display workflow', () => {
      const model = mockModels[0];

      // Step 1: Get capabilities text
      const capText = getCapabilityText(model);
      expect(capText).toContain('[Vision]');
      expect(capText).toContain('[Tools]');
      expect(capText).toContain('[Reasoning]');

      // Step 2: Format for display
      const display = formatModelForDisplay(model, true);
      expect(display).toContain('GPT-4');
      expect(display).toContain('[Vision]');
      expect(display).toContain('$0.03');

      // Step 3: Build checkbox display
      const checkboxDisplay = buildModelDisplayText(model, true, true);
      expect(checkboxDisplay).toContain('✓');
      expect(checkboxDisplay).toContain('GPT-4');
    });

    it('should complete Others filtering workflow', () => {
      // Step 1: Filter Others models
      const othersModels = filterOthersModels(mockModels);
      expect(othersModels).toHaveLength(1);
      expect(othersModels[0].owned_by).toContain('organization');

      // Step 2: Extract sub-providers if needed
      const subProviders = extractSubProviders(mockModels);
      expect(subProviders).toContain('openai');
      expect(subProviders).toContain('anthropic');
      expect(subProviders).toContain('moonshot');
    });

    it('should complete model persistence workflow', () => {
      const model = mockModels[0];

      // Step 1: Convert to provider model
      const providerModel = convertToProviderModel(model);
      expect(providerModel.id).toBe('openai/gpt-4');
      expect(providerModel.input).toEqual(['text', 'image']);

      // Step 2: Create config
      const config = createModelsJsonConfig([model]);
      expect(config.models).toHaveLength(1);
      expect(config.baseUrl).toBe('https://nano-gpt.com/v1');

      // Step 3: Verify can be converted back
      const persistedModel = convertPersistedToNanoGPTModel(config.models[0]);
      expect(persistedModel.id).toBe(model.id);
      expect(persistedModel.name).toBe(model.name);
    });

    it('should complete selection confirmation workflow', () => {
      const selectedModels = [mockModels[0], mockModels[1]];

      // Step 1: Build confirmation message
      const message = buildConfirmationMessage(selectedModels, 2);
      expect(message).toContain('Modelos seleccionados (2)');
      expect(message).toContain('GPT-4');
      expect(message).toContain('Claude 3');

      // Step 2: Create config for persistence
      const config = createModelsJsonConfig(selectedModels);
      expect(config.models).toHaveLength(2);
    });
  });

  describe('Pagination Workflow', () => {
    it('should handle complete pagination workflow', () => {
      const items = Array.from({ length: 45 }, (_, i) => `item-${i}`);
      const pageSize = 20;

      // Step 1: Calculate pagination
      const pagination = calculatePagination(items.length, pageSize);
      expect(pagination.totalPages).toBe(3);

      // Step 2: Navigate through pages
      for (let page = 0; page < pagination.totalPages; page++) {
        // Build nav options
        const navOptions = buildNavOptions(page, pagination.totalPages, true);

        if (page === 0) {
          expect(navOptions).toContain('← Back to vendors');
          expect(navOptions).toContain('Next page →');
          expect(navOptions).not.toContain('← Previous page');
        } else if (page === pagination.totalPages - 1) {
          expect(navOptions).toContain('← Back to vendors');
          expect(navOptions).toContain('← Previous page');
          expect(navOptions).not.toContain('Next page →');
        } else {
          expect(navOptions).toContain('← Back to vendors');
          expect(navOptions).toContain('← Previous page');
          expect(navOptions).toContain('Next page →');
        }

        // Get page items
        const pageItems = pagination.getPageItems(page, items);
        if (page < 2) {
          expect(pageItems).toHaveLength(pageSize);
        } else {
          expect(pageItems).toHaveLength(5);
        }
      }
    });
  });

  describe('Provider Matching Workflow', () => {
    const testModel: NanoGPTModel = {
      id: 'moonshot/kimi-k2-instruct',
      object: 'model',
      created: 0,
      owned_by: 'moonshotai',
    };

    it('should complete provider matching workflow', () => {
      // Step 1: Normalize names
      const normalized1 = normalizeProviderName('moonshot');
      const normalized2 = normalizeProviderName('MoonShot AI');
      const normalized3 = normalizeProviderName('moonshotai');

      expect(normalized1).toBe('moonshot');
      expect(normalized2).toBe('moonshotai');
      expect(normalized3).toBe('moonshotai');

      // Step 2: Get provider label
      const label = getModelProviderLabel(testModel);
      expect(label).toBe('moonshotai');

      // Step 3: Get provider keys
      const keys = getModelProviderKeys(testModel);
      expect(keys).toContain('moonshotai');
      expect(keys).toContain('moonshot');

      // Step 4: Match provider
      expect(modelMatchesProvider(testModel, 'moonshot')).toBe(true);
      expect(modelMatchesProvider(testModel, 'Moonshot')).toBe(true);
      expect(modelMatchesProvider(testModel, 'moonshotai')).toBe(true);
      expect(modelMatchesProvider(testModel, 'openai')).toBe(false);
    });
  });

  describe('Model Vendor Extraction Workflow', () => {
    const mixedModels: NanoGPTModel[] = [
      { id: 'openai/gpt-4', object: 'model', created: 0, owned_by: 'openai' },
      { id: 'openai/gpt-3.5', object: 'model', created: 0, owned_by: 'openai' },
      {
        id: 'anthropic/claude',
        object: 'model',
        created: 0,
        owned_by: 'anthropic',
      },
      {
        id: 'moonshot/kimi',
        object: 'model',
        created: 0,
        owned_by: 'moonshotai',
      },
      {
        id: 'test/model',
        object: 'model',
        created: 0,
        owned_by: 'organization-owner',
      },
      { id: 'simple', object: 'model', created: 0, owned_by: '' },
    ];

    it('should complete vendor extraction and organization workflow', () => {
      // Step 1: Extract all vendors
      const vendors = extractVendorsFromModels(mixedModels);
      expect(vendors).toContain('openai');
      expect(vendors).toContain('anthropic');
      expect(vendors).toContain('moonshotai');
      expect(vendors).toContain('Others');
      expect(vendors).not.toContain('other');

      // Step 2: Extract sub-providers
      const subProviders = extractSubProviders(mixedModels);
      expect(subProviders).toContain('openai');
      expect(subProviders).toContain('anthropic');
      expect(subProviders).toContain('moonshot');
      expect(subProviders).toContain('test');
      expect(subProviders).not.toContain('simple');

      // Step 3: Filter by sub-provider
      const openaiModels = filterBySubProvider(mixedModels, 'openai');
      expect(openaiModels).toHaveLength(2);
    });
  });

  describe('Complex Filtering Scenarios', () => {
    const complexModels: NanoGPTModel[] = [
      {
        id: 'provider1/text-model',
        object: 'model',
        created: 0,
        owned_by: 'provider1',
        name: 'Text Model 1',
      },
      {
        id: 'provider1/vision-model',
        object: 'model',
        created: 0,
        owned_by: 'provider1',
        name: 'Vision Model 1',
        capabilities: { vision: true },
      },
      {
        id: 'provider2/tools-model',
        object: 'model',
        created: 0,
        owned_by: 'provider2',
        name: 'Tools Model',
        capabilities: { tool_calling: true },
      },
      {
        id: 'provider2/reasoning-model',
        object: 'model',
        created: 0,
        owned_by: 'provider2',
        name: 'Reasoning Model',
        capabilities: { reasoning: true },
      },
      {
        id: 'provider3/multi-model',
        object: 'model',
        created: 0,
        owned_by: 'provider3',
        name: 'Multi Model',
        capabilities: { vision: true, tool_calling: true, reasoning: true },
      },
    ];

    it('should filter by provider then by capability', () => {
      // Filter by provider1
      const provider1Models = complexModels.filter((m) =>
        modelMatchesProvider(m, 'provider1'),
      );
      expect(provider1Models).toHaveLength(2);

      // Then filter by vision
      const visionModels = filterByCapabilityOption(
        provider1Models,
        'Vision/image capable',
      );
      expect(visionModels).toHaveLength(1);
      expect(visionModels[0].id).toBe('provider1/vision-model');
    });

    it('should filter by capability then display correctly', () => {
      // Filter reasoning models
      const reasoningModels = filterModelsByCapability(
        complexModels,
        'reasoning',
      );
      expect(reasoningModels).toHaveLength(2);

      // Format each for display
      const displays = reasoningModels.map((m) =>
        formatModelForDisplay(m, false),
      );
      displays.forEach((display) => {
        expect(display).toContain('[Reasoning]');
      });
    });

    it('should handle multi-capability model correctly', () => {
      const multiModel = complexModels[4];

      // Get capabilities
      const caps = getCapabilityText(multiModel);
      expect(caps).toContain('[Vision]');
      expect(caps).toContain('[Tools]');
      expect(caps).toContain('[Reasoning]');

      // Should match all capability filters
      expect(
        filterByCapabilityOption([multiModel], 'Vision/image capable'),
      ).toHaveLength(1);
      expect(
        filterByCapabilityOption([multiModel], 'Function calling (Tools)'),
      ).toHaveLength(1);
      expect(
        filterByCapabilityOption([multiModel], 'Reasoning models'),
      ).toHaveLength(1);
    });
  });
});
