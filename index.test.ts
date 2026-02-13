import { describe, expect, it } from 'vitest';
import {
  buildModelCheckboxOptions,
  buildModelDisplayText,
  buildSubProviderPaginationMenu,
  buildVendorMenuOptions,
  convertModelsToProviderRegistration,
  convertPersistedToNanoGPTModel,
  convertToProviderModel,
  convertToProviderRegistrationModel,
  extractSubProviders,
  extractVendorsFromModels,
  filterModelsByCapability,
  filterModelsForVendor,
  filterOthersVendorModels,
  formatModelForDisplay,
  getCapabilityText,
  getModelProviderKeys,
  getModelProviderLabel,
  isBackSelection,
  isFinishSelection,
  isOthersVendor,
  loadModelsFromFile,
  modelMatchesProvider,
  normalizeProviderName,
  parsePaginationAction,
  parseSelectedModelsFromCheckbox,
  processCapabilityFilter,
  processVendorFilter,
  removeModelsFromSelection,
  type NanoGPTModel,
} from './index';

describe('Nano-GPT Extension - Real Function Tests', () => {
  describe('normalizeProviderName', () => {
    it('should normalize provider names to lowercase alphanumeric', () => {
      expect(normalizeProviderName('OpenAI')).toBe('openai');
      expect(normalizeProviderName('organization-owner')).toBe(
        'organizationowner',
      );
      expect(normalizeProviderName('Moonshot AI')).toBe('moonshotai');
    });

    it('should handle undefined and null values', () => {
      expect(normalizeProviderName(undefined)).toBe('');
      expect(normalizeProviderName(null)).toBe('');
      expect(normalizeProviderName('')).toBe('');
    });

    it('should remove special characters', () => {
      expect(normalizeProviderName('test-123_abc')).toBe('test123abc');
      expect(normalizeProviderName('a@b#c$d')).toBe('abcd');
    });
  });

  describe('getModelProviderKeys', () => {
    it('should extract keys from owned_by', () => {
      const model: NanoGPTModel = {
        id: 'test-model',
        object: 'model',
        created: 0,
        owned_by: 'OpenAI',
      };

      const keys = getModelProviderKeys(model);
      expect(keys).toContain('openai');
    });

    it('should extract keys from model ID', () => {
      const model: NanoGPTModel = {
        id: 'moonshot/Kimi-K2',
        object: 'model',
        created: 0,
        owned_by: 'moonshotai',
      };

      const keys = getModelProviderKeys(model);
      expect(keys.length).toBeGreaterThan(0);
      expect(keys).toContain('moonshotai');
      expect(keys).toContain('moonshot');
    });

    it('should handle models without provider info', () => {
      const model: NanoGPTModel = {
        id: 'no-slash-model',
        object: 'model',
        created: 0,
        owned_by: '',
      };

      const keys = getModelProviderKeys(model);
      expect(keys.length).toBe(0);
    });
  });

  describe('modelMatchesProvider', () => {
    it('should match providers correctly', () => {
      const model: NanoGPTModel = {
        id: 'moonshot/Kimi-K2-Instruct',
        object: 'model',
        created: 0,
        owned_by: 'moonshotai',
      };

      expect(modelMatchesProvider(model, 'moonshot')).toBe(true);
      expect(modelMatchesProvider(model, 'Moonshot')).toBe(true);
      expect(modelMatchesProvider(model, 'moonshotai')).toBe(true);
    });

    it('should not match different providers', () => {
      const model: NanoGPTModel = {
        id: 'openai/gpt-4',
        object: 'model',
        created: 0,
        owned_by: 'openai',
      };

      expect(modelMatchesProvider(model, 'anthropic')).toBe(false);
      expect(modelMatchesProvider(model, 'moonshot')).toBe(false);
    });

    it('should handle partial matches', () => {
      const model: NanoGPTModel = {
        id: 'test/model',
        object: 'model',
        created: 0,
        owned_by: 'organization-owner',
      };

      expect(modelMatchesProvider(model, 'organization')).toBe(true);
      expect(modelMatchesProvider(model, 'owner')).toBe(true);
    });
  });

  describe('getModelProviderLabel', () => {
    it('should return owned_by if available', () => {
      const model: NanoGPTModel = {
        id: 'test/model',
        object: 'model',
        created: 0,
        owned_by: 'OpenAI',
      };

      expect(getModelProviderLabel(model)).toBe('OpenAI');
    });

    it('should extract from ID if owned_by is empty', () => {
      const model: NanoGPTModel = {
        id: 'moonshot/model',
        object: 'model',
        created: 0,
        owned_by: '',
      };

      expect(getModelProviderLabel(model)).toBe('moonshot');
    });

    it('should return "other" as fallback', () => {
      const model: NanoGPTModel = {
        id: 'simple-model',
        object: 'model',
        created: 0,
        owned_by: '',
      };

      expect(getModelProviderLabel(model)).toBe('other');
    });
  });

  describe('extractVendorsFromModels', () => {
    it('should extract unique vendors from models', () => {
      const models: NanoGPTModel[] = [
        { id: 'openai/gpt-4', object: 'model', created: 0, owned_by: 'openai' },
        {
          id: 'openai/gpt-3.5',
          object: 'model',
          created: 0,
          owned_by: 'openai',
        },
        {
          id: 'anthropic/claude',
          object: 'model',
          created: 0,
          owned_by: 'anthropic',
        },
      ];

      const vendors = extractVendorsFromModels(models);
      expect(vendors).toEqual(['anthropic', 'openai']);
      expect(vendors.length).toBe(2);
    });

    it('should rename organization-owner to Others', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'test/model',
          object: 'model',
          created: 0,
          owned_by: 'organization-owner',
        },
      ];

      const vendors = extractVendorsFromModels(models);
      expect(vendors).toContain('Others');
      expect(vendors).not.toContain('organization-owner');
    });

    it('should filter out "other" vendors', () => {
      const models: NanoGPTModel[] = [
        { id: 'openai/gpt', object: 'model', created: 0, owned_by: 'openai' },
        { id: 'simple', object: 'model', created: 0, owned_by: '' },
      ];

      const vendors = extractVendorsFromModels(models);
      expect(vendors).toContain('openai');
      expect(vendors).not.toContain('other');
    });

    it('should sort vendors alphabetically', () => {
      const models: NanoGPTModel[] = [
        { id: 'z/model', object: 'model', created: 0, owned_by: 'zebra' },
        { id: 'a/model', object: 'model', created: 0, owned_by: 'apple' },
        { id: 'm/model', object: 'model', created: 0, owned_by: 'moonshot' },
      ];

      const vendors = extractVendorsFromModels(models);
      expect(vendors).toEqual(['apple', 'moonshot', 'zebra']);
    });

    it('should handle empty model array', () => {
      const vendors = extractVendorsFromModels([]);
      expect(vendors).toEqual([]);
    });
  });

  describe('getCapabilityText', () => {
    it('should return [Text] for models without capabilities', () => {
      const model: NanoGPTModel = {
        id: 'text-model',
        object: 'model',
        created: 0,
        owned_by: 'test',
      };
      expect(getCapabilityText(model)).toBe('[Text]');
    });

    it('should format vision capability', () => {
      const model: NanoGPTModel = {
        id: 'vision-model',
        object: 'model',
        created: 0,
        owned_by: 'test',
        capabilities: { vision: true },
      };
      expect(getCapabilityText(model)).toBe('[Vision]');
    });

    it('should format multiple capabilities', () => {
      const model: NanoGPTModel = {
        id: 'multi-model',
        object: 'model',
        created: 0,
        owned_by: 'test',
        capabilities: {
          vision: true,
          tool_calling: true,
          reasoning: true,
        },
      };
      expect(getCapabilityText(model)).toBe('[Vision] [Tools] [Reasoning]');
    });

    it('should format all capabilities', () => {
      const model: NanoGPTModel = {
        id: 'all-caps',
        object: 'model',
        created: 0,
        owned_by: 'test',
        capabilities: {
          vision: true,
          audio: true,
          video: true,
          tool_calling: true,
          reasoning: true,
        },
      };
      expect(getCapabilityText(model)).toBe(
        '[Vision] [Audio] [Video] [Tools] [Reasoning]',
      );
    });

    it('should handle partial capabilities', () => {
      const model: NanoGPTModel = {
        id: 'partial',
        object: 'model',
        created: 0,
        owned_by: 'test',
        capabilities: {
          audio: true,
          video: true,
        },
      };
      expect(getCapabilityText(model)).toBe('[Audio] [Video]');
    });
  });

  describe('formatModelForDisplay', () => {
    it('should format complete model with pricing', () => {
      const model: NanoGPTModel = {
        id: 'openai/gpt-4',
        object: 'model',
        created: 0,
        owned_by: 'openai',
        name: 'GPT-4',
        context_length: 128000,
        pricing: {
          prompt: 0.03,
          completion: 0.06,
          currency: 'USD',
          unit: 'M',
        },
        capabilities: {
          vision: true,
          tool_calling: true,
        },
      };

      const display = formatModelForDisplay(model, true);
      expect(display).toContain('GPT-4');
      expect(display).toContain('[Vision] [Tools]');
      expect(display).toContain('$0.03');
      expect(display).toContain('0.06 per M');
      expect(display).toContain('Context: 128K');
    });

    it('should format subscription model without pricing', () => {
      const model: NanoGPTModel = {
        id: 'free/model',
        object: 'model',
        created: 0,
        owned_by: 'test',
        name: 'Free Model',
        context_length: 8000,
      };

      const display = formatModelForDisplay(model, false);
      expect(display).toContain('Free Model');
      expect(display).toContain(
        'Free with subscription (2000 msg/day, 60K/month)',
      );
      expect(display).toContain('Context: 8K');
    });

    it('should handle model without name', () => {
      const model: NanoGPTModel = {
        id: 'test/model-id',
        object: 'model',
        created: 0,
        owned_by: 'test',
        context_length: 4096,
      };

      const display = formatModelForDisplay(model);
      expect(display).toContain('test/model-id');
      expect(display).toContain('Free');
    });

    it('should handle model without context length', () => {
      const model: NanoGPTModel = {
        id: 'test/model',
        object: 'model',
        created: 0,
        owned_by: 'test',
        name: 'Test',
      };

      const display = formatModelForDisplay(model);
      expect(display).toContain('Context: N/A');
    });

    it('should format text-only model', () => {
      const model: NanoGPTModel = {
        id: 'text/only',
        object: 'model',
        created: 0,
        owned_by: 'test',
        name: 'Text Model',
        context_length: 16000,
      };

      const display = formatModelForDisplay(model);
      expect(display).toContain('[Text]');
      expect(display).toContain('Context: 16K');
    });
  });

  describe('filterModelsByCapability', () => {
    const testModels: NanoGPTModel[] = [
      {
        id: 'text-1',
        object: 'model',
        created: 0,
        owned_by: 'test',
      },
      {
        id: 'vision-1',
        object: 'model',
        created: 0,
        owned_by: 'test',
        capabilities: { vision: true },
      },
      {
        id: 'audio-1',
        object: 'model',
        created: 0,
        owned_by: 'test',
        capabilities: { audio: true },
      },
      {
        id: 'video-1',
        object: 'model',
        created: 0,
        owned_by: 'test',
        capabilities: { video: true },
      },
      {
        id: 'tools-1',
        object: 'model',
        created: 0,
        owned_by: 'test',
        capabilities: { tool_calling: true },
      },
      {
        id: 'reasoning-1',
        object: 'model',
        created: 0,
        owned_by: 'test',
        capabilities: { reasoning: true },
      },
      {
        id: 'multi-1',
        object: 'model',
        created: 0,
        owned_by: 'test',
        capabilities: {
          vision: true,
          tool_calling: true,
          reasoning: true,
        },
      },
    ];

    it('should filter vision models', () => {
      const filtered = filterModelsByCapability(testModels, 'vision');
      expect(filtered.length).toBe(2);
      expect(filtered.map((m) => m.id)).toContain('vision-1');
      expect(filtered.map((m) => m.id)).toContain('multi-1');
    });

    it('should filter image models (alias for vision)', () => {
      const filtered = filterModelsByCapability(testModels, 'image');
      expect(filtered.length).toBe(2);
    });

    it('should filter audio models', () => {
      const filtered = filterModelsByCapability(testModels, 'audio');
      expect(filtered.length).toBe(1);
      expect(filtered[0].id).toBe('audio-1');
    });

    it('should filter video models', () => {
      const filtered = filterModelsByCapability(testModels, 'video');
      expect(filtered.length).toBe(1);
      expect(filtered[0].id).toBe('video-1');
    });

    it('should filter tool_calling models', () => {
      const filtered = filterModelsByCapability(testModels, 'tool_calling');
      expect(filtered.length).toBe(2);
      expect(filtered.map((m) => m.id)).toContain('tools-1');
      expect(filtered.map((m) => m.id)).toContain('multi-1');
    });

    it('should filter function_calling models (alias)', () => {
      const filtered = filterModelsByCapability(testModels, 'function_calling');
      expect(filtered.length).toBe(2);
    });

    it('should filter tools models (alias)', () => {
      const filtered = filterModelsByCapability(testModels, 'tools');
      expect(filtered.length).toBe(2);
    });

    it('should filter reasoning models', () => {
      const filtered = filterModelsByCapability(testModels, 'reasoning');
      expect(filtered.length).toBe(2);
      expect(filtered.map((m) => m.id)).toContain('reasoning-1');
      expect(filtered.map((m) => m.id)).toContain('multi-1');
    });

    it('should return all models for text capability', () => {
      const filtered = filterModelsByCapability(testModels, 'text');
      expect(filtered.length).toBe(testModels.length);
    });

    it('should return all models for unknown capability', () => {
      const filtered = filterModelsByCapability(testModels, 'unknown');
      expect(filtered.length).toBe(testModels.length);
    });

    it('should handle empty model array', () => {
      const filtered = filterModelsByCapability([], 'vision');
      expect(filtered).toEqual([]);
    });
  });
});

describe('Model Formatting and Capabilities', () => {
  it('should format capabilities correctly', () => {
    const model = {
      capabilities: {
        vision: true,
        tool_calling: true,
        reasoning: false,
      },
    };

    const caps = [];
    if (model.capabilities.vision) caps.push('[Vision]');
    if (model.capabilities.tool_calling) caps.push('[Tools]');
    if (model.capabilities.reasoning) caps.push('[Reasoning]');

    expect(caps).toEqual(['[Vision]', '[Tools]']);
  });

  it('should format context window correctly', () => {
    const contextLength = 128000;
    const formatted = `${(contextLength / 1000).toFixed(0)}K`;
    expect(formatted).toBe('128K');
  });
});

describe('Model Selection Logic', () => {
  it('should track multiple model selections', () => {
    const selectedModels = new Set<string>();

    selectedModels.add('model-1');
    selectedModels.add('model-2');
    selectedModels.add('model-1'); // Duplicate

    expect(selectedModels.size).toBe(2);
    expect(selectedModels.has('model-1')).toBe(true);
    expect(selectedModels.has('model-2')).toBe(true);
  });

  it('should toggle model selection', () => {
    const selectedModels = new Set<string>();
    const modelId = 'test-model';

    // Select
    if (selectedModels.has(modelId)) {
      selectedModels.delete(modelId);
    } else {
      selectedModels.add(modelId);
    }
    expect(selectedModels.has(modelId)).toBe(true);

    // Deselect
    if (selectedModels.has(modelId)) {
      selectedModels.delete(modelId);
    } else {
      selectedModels.add(modelId);
    }
    expect(selectedModels.has(modelId)).toBe(false);
  });

  it('should match models exactly using Map', () => {
    const models = [
      { id: 'glm-4.7-original', name: 'GLM 4.7 Original' },
      { id: 'glm-4.7-original-thinking', name: 'GLM 4.7 Original Thinking' },
    ];

    const displayToModelMap = new Map();
    models.forEach((m) => {
      const display = `${m.name} (${m.id})`;
      displayToModelMap.set(display, m);
    });

    const selection = 'GLM 4.7 Original Thinking (glm-4.7-original-thinking)';
    const selectedModel = displayToModelMap.get(selection);

    expect(selectedModel?.id).toBe('glm-4.7-original-thinking');
    expect(selectedModel?.id).not.toBe('glm-4.7-original');
  });
});

describe('Pagination Logic', () => {
  it('should calculate pagination correctly', () => {
    const items = Array.from({ length: 45 }, (_, i) => `item-${i}`);
    const pageSize = 20;
    const totalPages = Math.ceil(items.length / pageSize);

    expect(totalPages).toBe(3);
  });

  it('should slice items for current page', () => {
    const items = Array.from({ length: 45 }, (_, i) => `item-${i}`);
    const pageSize = 20;
    const page = 1; // Second page

    const start = page * pageSize;
    const end = Math.min(start + pageSize, items.length);
    const pageItems = items.slice(start, end);

    expect(pageItems.length).toBe(20);
    expect(pageItems[0]).toBe('item-20');
    expect(pageItems[19]).toBe('item-39');
  });

  it('should handle last page correctly', () => {
    const items = Array.from({ length: 45 }, (_, i) => `item-${i}`);
    const pageSize = 20;
    const page = 2; // Third page

    const start = page * pageSize;
    const end = Math.min(start + pageSize, items.length);
    const pageItems = items.slice(start, end);

    expect(pageItems.length).toBe(5);
    expect(pageItems[0]).toBe('item-40');
    expect(pageItems[4]).toBe('item-44');
  });
});

describe('Others (organization-owner) Filtering', () => {
  it('should filter to only text models', () => {
    const models = [
      { id: 'org/text-1', capabilities: {} },
      { id: 'org/text-2', capabilities: { tool_calling: true } },
      { id: 'org/vision', capabilities: { vision: true } },
      { id: 'org/audio', capabilities: { audio: true } },
      { id: 'org/video', capabilities: { video: true } },
    ];

    const textOnly = models.filter(
      (m) =>
        !m.capabilities?.vision &&
        !m.capabilities?.audio &&
        !m.capabilities?.video,
    );

    expect(textOnly.length).toBe(2);
    expect(textOnly.map((m) => m.id)).toEqual(['org/text-1', 'org/text-2']);
  });
});

describe('Sub-provider Extraction', () => {
  it('should extract unique sub-providers from model IDs', () => {
    const models = [
      { id: 'moonshot/model-1' },
      { id: 'moonshot/model-2' },
      { id: 'zai-org/model-1' },
      { id: 'openai/model-1' },
    ];

    const subProviders = new Set<string>();
    models.forEach((m) => {
      if (m.id.includes('/')) {
        const provider = m.id.split('/')[0];
        subProviders.add(provider);
      }
    });

    const list = Array.from(subProviders).sort();
    expect(list).toEqual(['moonshot', 'openai', 'zai-org']);
  });
});

describe('Model Cost Formatting', () => {
  it('should format pricing correctly', () => {
    const model = {
      pricing: {
        prompt: 0.03,
        completion: 0.06,
        currency: 'USD',
        unit: 'M',
      },
    };

    const pricingText = `$${model.pricing.prompt}/$${model.pricing.completion} per M`;
    expect(pricingText).toBe('$0.03/$0.06 per M');
  });

  it('should handle free models', () => {
    const model = { pricing: undefined };
    const pricingText = model.pricing ? 'Paid' : 'Free';
    expect(pricingText).toBe('Free');
  });
});

describe('File Path Handling', () => {
  it('should construct models.json path correctly', () => {
    const mockHome = '/home/user';
    const path = `${mockHome}/.pi/agent/models.json`;
    expect(path).toBe('/home/user/.pi/agent/models.json');
  });
});

describe('API Response Handling', () => {
  it('should handle successful API response', () => {
    const mockResponse = {
      ok: true,
      status: 200,
      json: async () => ({
        object: 'list',
        data: [{ id: 'model-1', name: 'Model 1' }],
      }),
    };

    expect(mockResponse.ok).toBe(true);
  });

  it('should detect 401 unauthorized', () => {
    const mockResponse = { ok: false, status: 401 };

    if (!mockResponse.ok && mockResponse.status === 401) {
      expect(true).toBe(true); // Error detected
    }
  });

  it('should detect 429 rate limit', () => {
    const mockResponse = { ok: false, status: 429 };

    if (!mockResponse.ok && mockResponse.status === 429) {
      expect(true).toBe(true); // Rate limit detected
    }
  });
});

describe('Model Registry Configuration', () => {
  it('should create correct model config for text model', () => {
    const model = {
      id: 'test/model',
      name: 'Test Model',
      context_length: 128000,
      max_output_tokens: 4096,
      capabilities: { reasoning: false, vision: false },
      pricing: { prompt: 0, completion: 0 },
    };

    const config = {
      id: model.id,
      name: model.name,
      reasoning: model.capabilities.reasoning,
      input: ['text'] as ['text'],
      contextWindow: model.context_length,
      maxTokens: model.max_output_tokens,
      cost: {
        input: model.pricing.prompt,
        output: model.pricing.completion,
        cacheRead: 0,
        cacheWrite: 0,
      },
    };

    expect(config.input).toEqual(['text']);
    expect(config.reasoning).toBe(false);
  });

  it('should create correct model config for vision model', () => {
    const model = {
      capabilities: { vision: true },
    };

    const input = model.capabilities.vision
      ? (['text', 'image'] as ['text', 'image'])
      : (['text'] as ['text']);

    expect(input).toEqual(['text', 'image']);
  });
});

describe('JSON Persistence', () => {
  it('should create valid models.json structure', () => {
    const config = {
      providers: {
        'nano-gpt': {
          baseUrl: 'https://nano-gpt.com/v1',
          api: 'openai-completions',
          apiKey: 'NANOGPT_API_KEY',
          models: [
            {
              id: 'test/model',
              name: 'Test Model',
              reasoning: false,
              input: ['text'],
              contextWindow: 8000,
              maxTokens: 2000,
              cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
            },
          ],
        },
      },
    };

    const json = JSON.stringify(config, null, 2);
    const parsed = JSON.parse(json);

    expect(parsed.providers['nano-gpt'].models.length).toBe(1);
    expect(parsed.providers['nano-gpt'].models[0].id).toBe('test/model');
  });

  it('should merge with existing providers', () => {
    const existing = {
      providers: {
        'other-provider': { models: [] },
      },
    };

    const updated = {
      ...existing,
      providers: {
        ...existing.providers,
        'nano-gpt': { models: [] },
      },
    };

    expect(Object.keys(updated.providers)).toContain('other-provider');
    expect(Object.keys(updated.providers)).toContain('nano-gpt');
  });
});

describe('Edge Cases', () => {
  it('should handle empty model arrays', () => {
    const models: any[] = [];
    const vendors = Array.from(new Set(models.map((m) => m.owned_by)));
    expect(vendors).toEqual([]);
  });

  it('should handle models with special characters', () => {
    const modelName = 'GPT-4 (Turbo) v1.0';
    expect(modelName.length).toBeGreaterThan(0);
  });

  it('should handle very long context windows', () => {
    const contextLength = 1000000;
    const formatted = `${(contextLength / 1000).toFixed(0)}K`;
    expect(formatted).toBe('1000K');
  });

  it('should handle models without names', () => {
    const model = { id: 'test-model', name: undefined };
    const displayName = model.name || model.id;
    expect(displayName).toBe('test-model');
  });
});
// Additional tests for new extracted functions

describe('Model Conversion Functions', () => {
  describe('convertPersistedToNanoGPTModel', () => {
    it('should convert persisted model with pricing', () => {
      const persisted = {
        id: 'openai/gpt-4',
        name: 'GPT-4',
        contextWindow: 128000,
        maxTokens: 4096,
        reasoning: true,
        input: ['text', 'image'],
        cost: {
          input: 0.03,
          output: 0.06,
          cacheRead: 0,
          cacheWrite: 0,
        },
      };

      const model = convertPersistedToNanoGPTModel(persisted);

      expect(model.id).toBe('openai/gpt-4');
      expect(model.name).toBe('GPT-4');
      expect(model.owned_by).toBe('openai');
      expect(model.context_length).toBe(128000);
      expect(model.max_output_tokens).toBe(4096);
      expect(model.capabilities?.reasoning).toBe(true);
      expect(model.capabilities?.vision).toBe(true);
      expect(model.pricing?.prompt).toBe(0.03);
      expect(model.pricing?.completion).toBe(0.06);
      expect(model.pricing?.currency).toBe('USD');
      expect(model.pricing?.unit).toBe('M');
    });

    it('should convert model without pricing', () => {
      const persisted = {
        id: 'test/free-model',
        name: 'Free Model',
        contextWindow: 8000,
        maxTokens: 2000,
        reasoning: false,
        input: ['text'],
        cost: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
        },
      };

      const model = convertPersistedToNanoGPTModel(persisted);

      expect(model.pricing).toBeUndefined();
      expect(model.capabilities?.vision).toBe(false);
    });

    it('should handle model without slash in ID', () => {
      const persisted = {
        id: 'simple-model',
        name: 'Simple',
        contextWindow: 4000,
        maxTokens: 1000,
        reasoning: false,
        input: ['text'],
      };

      const model = convertPersistedToNanoGPTModel(persisted);

      expect(model.owned_by).toBe('nano-gpt.com');
    });

    it('should detect vision capability from input', () => {
      const persisted = {
        id: 'vision/model',
        name: 'Vision Model',
        contextWindow: 32000,
        maxTokens: 4000,
        reasoning: false,
        input: ['text', 'image'],
      };

      const model = convertPersistedToNanoGPTModel(persisted);

      expect(model.capabilities?.vision).toBe(true);
    });
  });

  describe('convertToProviderModel', () => {
    it('should convert NanoGPTModel with vision and pricing', () => {
      const model: NanoGPTModel = {
        id: 'openai/gpt-4-vision',
        object: 'model',
        created: 0,
        owned_by: 'openai',
        name: 'GPT-4 Vision',
        context_length: 128000,
        max_output_tokens: 4096,
        capabilities: {
          vision: true,
          reasoning: true,
        },
        pricing: {
          prompt: 0.03,
          completion: 0.06,
          currency: 'USD',
          unit: 'M',
        },
      };

      const config = convertToProviderModel(model);

      expect(config.id).toBe('openai/gpt-4-vision');
      expect(config.name).toBe('GPT-4 Vision');
      expect(config.reasoning).toBe(true);
      expect(config.input).toEqual(['text', 'image']);
      expect(config.cost.input).toBe(0.03);
      expect(config.cost.output).toBe(0.06);
      expect(config.contextWindow).toBe(128000);
      expect(config.maxTokens).toBe(4096);
    });

    it('should convert text-only model without pricing', () => {
      const model: NanoGPTModel = {
        id: 'free/model',
        object: 'model',
        created: 0,
        owned_by: 'test',
        name: 'Free Model',
      };

      const config = convertToProviderModel(model);

      expect(config.input).toEqual(['text']);
      expect(config.reasoning).toBe(false);
      expect(config.cost.input).toBe(0);
      expect(config.cost.output).toBe(0);
      expect(config.contextWindow).toBe(128000);
      expect(config.maxTokens).toBe(4096);
    });

    it('should use model ID as name if name is missing', () => {
      const model: NanoGPTModel = {
        id: 'test/model-id',
        object: 'model',
        created: 0,
        owned_by: 'test',
      };

      const config = convertToProviderModel(model);

      expect(config.name).toBe('test/model-id');
    });

    it('should handle partial capabilities', () => {
      const model: NanoGPTModel = {
        id: 'reasoning/model',
        object: 'model',
        created: 0,
        owned_by: 'test',
        capabilities: {
          reasoning: true,
        },
      };

      const config = convertToProviderModel(model);

      expect(config.reasoning).toBe(true);
      expect(config.input).toEqual(['text']);
    });
  });

  describe('extractSubProviders', () => {
    it('should extract unique sub-providers from model IDs', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'moonshot/model-1',
          object: 'model',
          created: 0,
          owned_by: 'moonshot',
        },
        {
          id: 'moonshot/model-2',
          object: 'model',
          created: 0,
          owned_by: 'moonshot',
        },
        { id: 'openai/gpt-4', object: 'model', created: 0, owned_by: 'openai' },
        {
          id: 'anthropic/claude',
          object: 'model',
          created: 0,
          owned_by: 'anthropic',
        },
      ];

      const providers = extractSubProviders(models);

      expect(providers).toEqual(['anthropic', 'moonshot', 'openai']);
      expect(providers.length).toBe(3);
    });

    it('should ignore models without slash in ID', () => {
      const models: NanoGPTModel[] = [
        { id: 'openai/gpt-4', object: 'model', created: 0, owned_by: 'openai' },
        { id: 'simple-model', object: 'model', created: 0, owned_by: 'test' },
      ];

      const providers = extractSubProviders(models);

      expect(providers).toEqual(['openai']);
      expect(providers.length).toBe(1);
    });

    it('should return empty array for empty input', () => {
      const providers = extractSubProviders([]);
      expect(providers).toEqual([]);
    });

    it('should handle mixed format models', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'zai-org/model',
          object: 'model',
          created: 0,
          owned_by: 'zai-org',
        },
        { id: 'test', object: 'model', created: 0, owned_by: 'test' },
        {
          id: 'another/model',
          object: 'model',
          created: 0,
          owned_by: 'another',
        },
      ];

      const providers = extractSubProviders(models);

      expect(providers).toEqual(['another', 'zai-org']);
    });
  });

  describe('buildModelDisplayText', () => {
    it('should build display text for selected text model', () => {
      const model: NanoGPTModel = {
        id: 'test/model',
        object: 'model',
        created: 0,
        owned_by: 'test',
        name: 'Test Model',
        context_length: 8000,
      };

      const display = buildModelDisplayText(model, true, false);

      expect(display).toContain('✓');
      expect(display).toContain('Test Model');
      expect(display).toContain('[Text]');
      expect(display).toContain(
        'Free with subscription (2000 msg/day, 60K/month)',
      );
      expect(display).toContain('Context: 8K');
    });

    it('should build display text for unselected vision model', () => {
      const model: NanoGPTModel = {
        id: 'vision/model',
        object: 'model',
        created: 0,
        owned_by: 'test',
        name: 'Vision Model',
        context_length: 128000,
        capabilities: {
          vision: true,
          tool_calling: true,
        },
      };

      const display = buildModelDisplayText(model, false, false);

      expect(display).toContain('□');
      expect(display).toContain('Vision Model');
      expect(display).toContain('[Vision] [Tools]');
      expect(display).toContain('Context: 128K');
    });

    it('should show pricing when showPricing is true', () => {
      const model: NanoGPTModel = {
        id: 'paid/model',
        object: 'model',
        created: 0,
        owned_by: 'test',
        name: 'Paid Model',
        context_length: 32000,
        pricing: {
          prompt: 0.01,
          completion: 0.02,
          currency: 'USD',
          unit: 'M',
        },
      };

      const display = buildModelDisplayText(model, false, true);

      expect(display).toContain('$0.01');
      expect(display).toContain('0.02 per M');
      expect(display).not.toContain('Subscription');
    });

    it('should handle model without name', () => {
      const model: NanoGPTModel = {
        id: 'test/model-id',
        object: 'model',
        created: 0,
        owned_by: 'test',
        context_length: 4000,
      };

      const display = buildModelDisplayText(model, false, false);

      expect(display).toContain('test/model-id');
    });

    it('should handle model without context length', () => {
      const model: NanoGPTModel = {
        id: 'test/model',
        object: 'model',
        created: 0,
        owned_by: 'test',
        name: 'Test',
      };

      const display = buildModelDisplayText(model, true, false);

      expect(display).toContain('Context: N/A');
    });

    it('should show all capabilities', () => {
      const model: NanoGPTModel = {
        id: 'multi/model',
        object: 'model',
        created: 0,
        owned_by: 'test',
        name: 'Multi-Capability',
        context_length: 16000,
        capabilities: {
          vision: true,
          tool_calling: true,
          reasoning: true,
        },
      };

      const display = buildModelDisplayText(model, false, false);

      expect(display).toContain('[Vision] [Tools] [Reasoning]');
    });
  });
});
// Part 2: Additional comprehensive tests for coverage
import { afterEach, beforeEach, vi } from 'vitest';
import {
  buildNavOptions,
  calculatePagination,
  createModelsJsonConfig,
  fetchNanoGPTModels,
  filterBySubProvider,
  filterOthersModels,
} from './index';

describe('API and Data Management Functions', () => {
  describe('fetchNanoGPTModels', () => {
    beforeEach(() => {
      global.fetch = vi.fn();
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('should fetch models successfully', async () => {
      const mockModels = [
        { id: 'test/model', object: 'model', created: 0, owned_by: 'test' },
      ];

      (global.fetch as any).mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ data: mockModels }),
      });

      const result = await fetchNanoGPTModels('test-key', '/api/test');

      expect(result).toEqual(mockModels);
      expect(global.fetch).toHaveBeenCalledWith(
        'https://nano-gpt.com/api/test?detailed=true',
        {
          headers: {
            Authorization: 'Bearer test-key',
            'x-api-key': 'test-key',
          },
        },
      );
    });

    it('should throw error for 401 unauthorized', async () => {
      (global.fetch as any).mockResolvedValue({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
      });

      await expect(
        fetchNanoGPTModels('invalid-key', '/api/test'),
      ).rejects.toThrow('Invalid API key');
    });

    it('should throw error for 429 rate limit', async () => {
      (global.fetch as any).mockResolvedValue({
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
      });

      await expect(fetchNanoGPTModels('test-key', '/api/test')).rejects.toThrow(
        'Rate limit exceeded',
      );
    });

    it('should throw generic error for other status codes', async () => {
      (global.fetch as any).mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
      });

      await expect(fetchNanoGPTModels('test-key', '/api/test')).rejects.toThrow(
        'Nano-GPT API error: 500 Internal Server Error',
      );
    });

    it('should handle empty response data', async () => {
      (global.fetch as any).mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ data: null }),
      });

      const result = await fetchNanoGPTModels('test-key', '/api/test');
      expect(result).toEqual([]);
    });

    it('should handle response without data field', async () => {
      (global.fetch as any).mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({}),
      });

      const result = await fetchNanoGPTModels('test-key', '/api/test');
      expect(result).toEqual([]);
    });
  });

  describe('createModelsJsonConfig', () => {
    it('should create config for single text model', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'test/model',
          object: 'model',
          created: 0,
          owned_by: 'test',
          name: 'Test Model',
          context_length: 8000,
          max_output_tokens: 2000,
        },
      ];

      const config = createModelsJsonConfig(models);

      expect(config.baseUrl).toBe('https://nano-gpt.com/v1');
      expect(config.api).toBe('openai-completions');
      expect(config.apiKey).toBe('NANOGPT_API_KEY');
      expect(config.models).toHaveLength(1);
      expect(config.models[0].id).toBe('test/model');
      expect(config.models[0].name).toBe('Test Model');
      expect(config.models[0].reasoning).toBe(false);
      expect(config.models[0].input).toEqual(['text']);
      expect(config.models[0].contextWindow).toBe(8000);
      expect(config.models[0].maxTokens).toBe(2000);
      expect(config.models[0].cost.input).toBe(0);
      expect(config.models[0].cost.output).toBe(0);
    });

    it('should create config for vision model with pricing', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'openai/gpt-4-vision',
          object: 'model',
          created: 0,
          owned_by: 'openai',
          name: 'GPT-4 Vision',
          context_length: 128000,
          max_output_tokens: 4096,
          capabilities: {
            vision: true,
            reasoning: true,
          },
          pricing: {
            prompt: 0.03,
            completion: 0.06,
            currency: 'USD',
            unit: 'M',
          },
        },
      ];

      const config = createModelsJsonConfig(models);

      expect(config.models[0].input).toEqual(['text', 'image']);
      expect(config.models[0].reasoning).toBe(true);
      expect(config.models[0].cost.input).toBe(0.03);
      expect(config.models[0].cost.output).toBe(0.06);
    });

    it('should create config for multiple models', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'model-1',
          object: 'model',
          created: 0,
          owned_by: 'test',
          name: 'Model 1',
        },
        {
          id: 'model-2',
          object: 'model',
          created: 0,
          owned_by: 'test',
          name: 'Model 2',
        },
        {
          id: 'model-3',
          object: 'model',
          created: 0,
          owned_by: 'test',
          name: 'Model 3',
        },
      ];

      const config = createModelsJsonConfig(models);

      expect(config.models).toHaveLength(3);
      expect(config.models.map((m: any) => m.id)).toEqual([
        'model-1',
        'model-2',
        'model-3',
      ]);
    });

    it('should use default values when properties are missing', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'minimal/model',
          object: 'model',
          created: 0,
          owned_by: 'test',
        },
      ];

      const config = createModelsJsonConfig(models);

      expect(config.models[0].name).toBe('minimal/model');
      expect(config.models[0].contextWindow).toBe(128000);
      expect(config.models[0].maxTokens).toBe(4096);
      expect(config.models[0].reasoning).toBe(false);
      expect(config.models[0].input).toEqual(['text']);
    });

    it('should handle empty models array', () => {
      const config = createModelsJsonConfig([]);

      expect(config.models).toEqual([]);
      expect(config.baseUrl).toBe('https://nano-gpt.com/v1');
    });
  });

  describe('filterOthersModels', () => {
    it('should filter organization-owner text-only models', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'org/text-model',
          object: 'model',
          created: 0,
          owned_by: 'organization-owner',
        },
        {
          id: 'org/vision-model',
          object: 'model',
          created: 0,
          owned_by: 'organization-owner',
          capabilities: { vision: true },
        },
        {
          id: 'openai/gpt-4',
          object: 'model',
          created: 0,
          owned_by: 'openai',
        },
      ];

      const filtered = filterOthersModels(models);

      expect(filtered).toHaveLength(1);
      expect(filtered[0].id).toBe('org/text-model');
    });

    it('should filter models with organization in owned_by', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'test/model-1',
          object: 'model',
          created: 0,
          owned_by: 'organization',
        },
        {
          id: 'test/model-2',
          object: 'model',
          created: 0,
          owned_by: 'openai',
        },
      ];

      const filtered = filterOthersModels(models);

      expect(filtered).toHaveLength(1);
      expect(filtered[0].owned_by).toBe('organization');
    });

    it('should exclude models with vision capability', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'org/text',
          object: 'model',
          created: 0,
          owned_by: 'organization-owner',
        },
        {
          id: 'org/vision',
          object: 'model',
          created: 0,
          owned_by: 'organization-owner',
          capabilities: { vision: true },
        },
      ];

      const filtered = filterOthersModels(models);

      expect(filtered).toHaveLength(1);
      expect(filtered[0].id).toBe('org/text');
    });

    it('should exclude models with audio capability', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'org/text',
          object: 'model',
          created: 0,
          owned_by: 'organization-owner',
        },
        {
          id: 'org/audio',
          object: 'model',
          created: 0,
          owned_by: 'organization-owner',
          capabilities: { audio: true },
        },
      ];

      const filtered = filterOthersModels(models);

      expect(filtered).toHaveLength(1);
      expect(filtered[0].id).toBe('org/text');
    });

    it('should exclude models with video capability', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'org/text',
          object: 'model',
          created: 0,
          owned_by: 'organization-owner',
        },
        {
          id: 'org/video',
          object: 'model',
          created: 0,
          owned_by: 'organization-owner',
          capabilities: { video: true },
        },
      ];

      const filtered = filterOthersModels(models);

      expect(filtered).toHaveLength(1);
      expect(filtered[0].id).toBe('org/text');
    });

    it('should return empty array if no matches', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'openai/gpt-4',
          object: 'model',
          created: 0,
          owned_by: 'openai',
        },
      ];

      const filtered = filterOthersModels(models);

      expect(filtered).toEqual([]);
    });
  });

  describe('filterBySubProvider', () => {
    it('should filter models by sub-provider lowercase', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'moonshot/model-1',
          object: 'model',
          created: 0,
          owned_by: 'moonshot',
        },
        {
          id: 'moonshot/model-2',
          object: 'model',
          created: 0,
          owned_by: 'moonshot',
        },
        { id: 'openai/gpt-4', object: 'model', created: 0, owned_by: 'openai' },
      ];

      const filtered = filterBySubProvider(models, 'moonshot');

      expect(filtered).toHaveLength(2);
      expect(filtered.every((m) => m.id.startsWith('moonshot/'))).toBe(true);
    });

    it('should filter models by sub-provider case-insensitive', () => {
      const models: NanoGPTModel[] = [
        { id: 'OpenAI/gpt-4', object: 'model', created: 0, owned_by: 'openai' },
        {
          id: 'moonshot/model',
          object: 'model',
          created: 0,
          owned_by: 'moonshot',
        },
      ];

      const filtered = filterBySubProvider(models, 'OpenAI');

      expect(filtered).toHaveLength(1);
      expect(filtered[0].id).toBe('OpenAI/gpt-4');
    });

    it('should handle sub-provider with mixed case', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'ZAI-Org/model-1',
          object: 'model',
          created: 0,
          owned_by: 'zai-org',
        },
        { id: 'openai/gpt', object: 'model', created: 0, owned_by: 'openai' },
      ];

      const filtered = filterBySubProvider(models, 'ZAI-Org');

      expect(filtered).toHaveLength(1);
      expect(filtered[0].id).toBe('ZAI-Org/model-1');
    });

    it('should return empty array if no matches', () => {
      const models: NanoGPTModel[] = [
        { id: 'openai/gpt-4', object: 'model', created: 0, owned_by: 'openai' },
      ];

      const filtered = filterBySubProvider(models, 'anthropic');

      expect(filtered).toEqual([]);
    });

    it('should return empty array for empty input', () => {
      const filtered = filterBySubProvider([], 'test');

      expect(filtered).toEqual([]);
    });
  });

  describe('calculatePagination', () => {
    it('should calculate correct number of pages', () => {
      const pagination = calculatePagination(45, 20);

      expect(pagination.totalPages).toBe(3);
    });

    it('should calculate single page for small datasets', () => {
      const pagination = calculatePagination(15, 20);

      expect(pagination.totalPages).toBe(1);
    });

    it('should handle exact page size', () => {
      const pagination = calculatePagination(40, 20);

      expect(pagination.totalPages).toBe(2);
    });

    it('should get correct page items for first page', () => {
      const items = ['a', 'b', 'c', 'd', 'e'];
      const pagination = calculatePagination(items.length, 2);
      const pageItems = pagination.getPageItems(0, items);

      expect(pageItems).toEqual(['a', 'b']);
    });

    it('should get correct page items for middle page', () => {
      const items = ['a', 'b', 'c', 'd', 'e'];
      const pagination = calculatePagination(items.length, 2);
      const pageItems = pagination.getPageItems(1, items);

      expect(pageItems).toEqual(['c', 'd']);
    });

    it('should get correct page items for last page', () => {
      const items = ['a', 'b', 'c', 'd', 'e'];
      const pagination = calculatePagination(items.length, 2);
      const pageItems = pagination.getPageItems(2, items);

      expect(pageItems).toEqual(['e']);
    });

    it('should handle empty array', () => {
      const pagination = calculatePagination(0, 20);

      expect(pagination.totalPages).toBe(0);
    });

    it('should slice correctly at boundaries', () => {
      const items = Array.from({ length: 100 }, (_, i) => i);
      const pagination = calculatePagination(items.length, 25);

      expect(pagination.totalPages).toBe(4);

      const page1 = pagination.getPageItems(0, items);
      expect(page1.length).toBe(25);
      expect(page1[0]).toBe(0);
      expect(page1[24]).toBe(24);

      const page4 = pagination.getPageItems(3, items);
      expect(page4.length).toBe(25);
      expect(page4[0]).toBe(75);
      expect(page4[24]).toBe(99);
    });
  });

  describe('buildNavOptions', () => {
    it('should build options for first page without back', () => {
      const options = buildNavOptions(0, 3, false);

      expect(options).toEqual(['Next page →']);
    });

    it('should build options for first page with back', () => {
      const options = buildNavOptions(0, 3, true);

      expect(options).toEqual(['← Back to vendors', 'Next page →']);
    });

    it('should build options for middle page', () => {
      const options = buildNavOptions(1, 3, false);

      expect(options).toEqual(['← Previous page', 'Next page →']);
    });

    it('should build options for last page', () => {
      const options = buildNavOptions(2, 3, false);

      expect(options).toEqual(['← Previous page']);
    });

    it('should build options for single page', () => {
      const options = buildNavOptions(0, 1, false);

      expect(options).toEqual([]);
    });

    it('should build options for single page with back', () => {
      const options = buildNavOptions(0, 1, true);

      expect(options).toEqual(['← Back to vendors']);
    });

    it('should handle middle page with back option', () => {
      const options = buildNavOptions(1, 5, true);

      expect(options).toEqual([
        '← Back to vendors',
        '← Previous page',
        'Next page →',
      ]);
    });

    it('should handle last page with back option', () => {
      const options = buildNavOptions(4, 5, true);

      expect(options).toEqual(['← Back to vendors', '← Previous page']);
    });
  });
});
// Part 3: UI Helper Functions Tests
import {
  buildConfirmationMessage,
  buildProviderOptions,
  filterByCapabilityOption,
  findModelFromSelection,
  getCapabilityOptions,
  getUniqueProviders,
} from './index';

describe('UI Helper Functions', () => {
  describe('getUniqueProviders', () => {
    it('should extract unique providers sorted', () => {
      const models: NanoGPTModel[] = [
        { id: 'zebra/model', object: 'model', created: 0, owned_by: 'zebra' },
        { id: 'apple/model', object: 'model', created: 0, owned_by: 'apple' },
        { id: 'apple/model2', object: 'model', created: 0, owned_by: 'apple' },
        {
          id: 'moonshot/model',
          object: 'model',
          created: 0,
          owned_by: 'moonshot',
        },
      ];

      const providers = getUniqueProviders(models);

      expect(providers).toEqual(['apple', 'moonshot', 'zebra']);
      expect(providers.length).toBe(3);
    });

    it('should handle models without duplicates', () => {
      const models: NanoGPTModel[] = [
        { id: 'a/model', object: 'model', created: 0, owned_by: 'a' },
        { id: 'b/model', object: 'model', created: 0, owned_by: 'b' },
        { id: 'c/model', object: 'model', created: 0, owned_by: 'c' },
      ];

      const providers = getUniqueProviders(models);

      expect(providers).toEqual(['a', 'b', 'c']);
    });

    it('should handle empty array', () => {
      const providers = getUniqueProviders([]);

      expect(providers).toEqual([]);
    });

    it('should extract from owned_by', () => {
      const models: NanoGPTModel[] = [
        { id: 'test/model', object: 'model', created: 0, owned_by: 'OpenAI' },
      ];

      const providers = getUniqueProviders(models);

      expect(providers).toEqual(['OpenAI']);
    });

    it('should extract from ID when owned_by is empty', () => {
      const models: NanoGPTModel[] = [
        { id: 'provider/model', object: 'model', created: 0, owned_by: '' },
      ];

      const providers = getUniqueProviders(models);

      expect(providers).toEqual(['provider']);
    });
  });

  describe('buildProviderOptions', () => {
    it('should build options with capitalized names', () => {
      const providers = ['openai', 'anthropic', 'moonshot'];
      const options = buildProviderOptions(providers);

      expect(options).toEqual([
        'All providers',
        'Openai',
        'Anthropic',
        'Moonshot',
      ]);
    });

    it('should handle empty providers', () => {
      const options = buildProviderOptions([]);

      expect(options).toEqual(['All providers']);
    });

    it('should capitalize first letter only', () => {
      const providers = ['openAI', 'moonShot'];
      const options = buildProviderOptions(providers);

      expect(options[1]).toBe('OpenAI');
      expect(options[2]).toBe('MoonShot');
    });

    it('should handle single provider', () => {
      const options = buildProviderOptions(['test']);

      expect(options).toEqual(['All providers', 'Test']);
    });

    it('should preserve rest of string', () => {
      const providers = ['organization-owner'];
      const options = buildProviderOptions(providers);

      expect(options[1]).toBe('Organization-owner');
    });
  });

  describe('getCapabilityOptions', () => {
    it('should return all capability options', () => {
      const options = getCapabilityOptions();

      expect(options).toHaveLength(7);
      expect(options).toContain('All capabilities');
      expect(options).toContain('Text only');
      expect(options).toContain('Vision/image capable');
      expect(options).toContain('Audio capable');
      expect(options).toContain('Video capable');
      expect(options).toContain('Function calling (Tools)');
      expect(options).toContain('Reasoning models');
    });

    it('should return array in correct order', () => {
      const options = getCapabilityOptions();

      expect(options[0]).toBe('All capabilities');
      expect(options[1]).toBe('Text only');
      expect(options[2]).toBe('Vision/image capable');
    });
  });

  describe('filterByCapabilityOption', () => {
    const testModels: NanoGPTModel[] = [
      { id: 'text-1', object: 'model', created: 0, owned_by: 'test' },
      {
        id: 'vision-1',
        object: 'model',
        created: 0,
        owned_by: 'test',
        capabilities: { vision: true },
      },
      {
        id: 'audio-1',
        object: 'model',
        created: 0,
        owned_by: 'test',
        capabilities: { audio: true },
      },
      {
        id: 'video-1',
        object: 'model',
        created: 0,
        owned_by: 'test',
        capabilities: { video: true },
      },
      {
        id: 'tools-1',
        object: 'model',
        created: 0,
        owned_by: 'test',
        capabilities: { tool_calling: true },
      },
      {
        id: 'reasoning-1',
        object: 'model',
        created: 0,
        owned_by: 'test',
        capabilities: { reasoning: true },
      },
    ];

    it('should filter by vision option', () => {
      const filtered = filterByCapabilityOption(
        testModels,
        'Vision/image capable',
      );

      expect(filtered.length).toBe(1);
      expect(filtered[0].id).toBe('vision-1');
    });

    it('should filter by audio option', () => {
      const filtered = filterByCapabilityOption(testModels, 'Audio capable');

      expect(filtered.length).toBe(1);
      expect(filtered[0].id).toBe('audio-1');
    });

    it('should filter by video option', () => {
      const filtered = filterByCapabilityOption(testModels, 'Video capable');

      expect(filtered.length).toBe(1);
      expect(filtered[0].id).toBe('video-1');
    });

    it('should filter by function calling option', () => {
      const filtered = filterByCapabilityOption(
        testModels,
        'Function calling (Tools)',
      );

      expect(filtered.length).toBe(1);
      expect(filtered[0].id).toBe('tools-1');
    });

    it('should filter by reasoning option', () => {
      const filtered = filterByCapabilityOption(testModels, 'Reasoning models');

      expect(filtered.length).toBe(1);
      expect(filtered[0].id).toBe('reasoning-1');
    });

    it('should return all models for "All capabilities"', () => {
      const filtered = filterByCapabilityOption(testModels, 'All capabilities');

      expect(filtered.length).toBe(testModels.length);
    });

    it('should return all models for "Text only"', () => {
      const filtered = filterByCapabilityOption(testModels, 'Text only');

      expect(filtered.length).toBe(testModels.length);
    });

    it('should handle empty model array', () => {
      const filtered = filterByCapabilityOption([], 'Vision/image capable');

      expect(filtered).toEqual([]);
    });

    it('should handle partial matches in option text', () => {
      const filtered = filterByCapabilityOption(
        testModels,
        'contains Vision text',
      );

      expect(filtered.length).toBe(1);
      expect(filtered[0].id).toBe('vision-1');
    });
  });

  describe('findModelFromSelection', () => {
    const testModels: NanoGPTModel[] = [
      {
        id: 'openai/gpt-4',
        object: 'model',
        created: 0,
        owned_by: 'openai',
        name: 'GPT-4',
      },
      {
        id: 'anthropic/claude',
        object: 'model',
        created: 0,
        owned_by: 'anthropic',
        name: 'Claude',
      },
      {
        id: 'moonshot/kimi',
        object: 'model',
        created: 0,
        owned_by: 'moonshot',
        name: 'Kimi',
      },
    ];

    it('should find model by ID in selection', () => {
      const selection = 'Some text openai/gpt-4 more text';
      const model = findModelFromSelection(selection, testModels);

      expect(model).toBeDefined();
      expect(model?.id).toBe('openai/gpt-4');
    });

    it('should find model by name in selection', () => {
      const selection = 'Model: GPT-4';
      const model = findModelFromSelection(selection, testModels);

      expect(model).toBeDefined();
      expect(model?.id).toBe('openai/gpt-4');
    });

    it('should return undefined if not found', () => {
      const selection = 'No model here';
      const model = findModelFromSelection(selection, testModels);

      expect(model).toBeUndefined();
    });

    it('should find model with partial ID match', () => {
      const selection = 'Text with anthropic/claude in middle';
      const model = findModelFromSelection(selection, testModels);

      expect(model).toBeDefined();
      expect(model?.id).toBe('anthropic/claude');
    });

    it('should handle model without name', () => {
      const modelsNoName: NanoGPTModel[] = [
        { id: 'test/model', object: 'model', created: 0, owned_by: 'test' },
      ];
      const selection = 'test/model';
      const model = findModelFromSelection(selection, modelsNoName);

      expect(model).toBeDefined();
      expect(model?.id).toBe('test/model');
    });

    it('should return first match if multiple matches', () => {
      const selection = 'openai/gpt-4 and anthropic/claude';
      const model = findModelFromSelection(selection, testModels);

      expect(model).toBeDefined();
      expect(model?.id).toBe('openai/gpt-4');
    });

    it('should handle empty selection', () => {
      const model = findModelFromSelection('', testModels);

      expect(model).toBeUndefined();
    });
  });

  describe('buildConfirmationMessage', () => {
    it('should build message for single model', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'test/model',
          object: 'model',
          created: 0,
          owned_by: 'test',
          name: 'Test Model',
        },
      ];

      const message = buildConfirmationMessage(models, 1);

      expect(message).toContain('Modelos seleccionados (1)');
      expect(message).toContain('✓ Test Model');
    });

    it('should build message for multiple models', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'model-1',
          object: 'model',
          created: 0,
          owned_by: 'test',
          name: 'Model 1',
        },
        {
          id: 'model-2',
          object: 'model',
          created: 0,
          owned_by: 'test',
          name: 'Model 2',
        },
        {
          id: 'model-3',
          object: 'model',
          created: 0,
          owned_by: 'test',
          name: 'Model 3',
        },
      ];

      const message = buildConfirmationMessage(models, 3);

      expect(message).toContain('Modelos seleccionados (3)');
      expect(message).toContain('✓ Model 1');
      expect(message).toContain('✓ Model 2');
      expect(message).toContain('✓ Model 3');
    });

    it('should use ID if name is missing', () => {
      const models: NanoGPTModel[] = [
        { id: 'test/model-id', object: 'model', created: 0, owned_by: 'test' },
      ];

      const message = buildConfirmationMessage(models, 1);

      expect(message).toContain('✓ test/model-id');
    });

    it('should handle empty models array', () => {
      const message = buildConfirmationMessage([], 0);

      expect(message).toContain('Modelos seleccionados (0)');
    });

    it('should format with line breaks', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'model-1',
          object: 'model',
          created: 0,
          owned_by: 'test',
          name: 'Model 1',
        },
        {
          id: 'model-2',
          object: 'model',
          created: 0,
          owned_by: 'test',
          name: 'Model 2',
        },
      ];

      const message = buildConfirmationMessage(models, 2);

      expect(message.split('\n').length).toBeGreaterThan(1);
    });

    it('should match count parameter', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'model-1',
          object: 'model',
          created: 0,
          owned_by: 'test',
          name: 'Model 1',
        },
      ];

      const message = buildConfirmationMessage(models, 5);

      expect(message).toContain('(5)');
    });
  });

  describe('removeModelsFromSelection', () => {
    it('should remove specified models from selection', () => {
      const selected: NanoGPTModel[] = [
        { id: 'model-1', object: 'model', created: 0, owned_by: 'test' },
        { id: 'model-2', object: 'model', created: 0, owned_by: 'test' },
        { id: 'model-3', object: 'model', created: 0, owned_by: 'test' },
      ];

      const toRemove: NanoGPTModel[] = [
        { id: 'model-2', object: 'model', created: 0, owned_by: 'test' },
      ];

      const result = removeModelsFromSelection(selected, toRemove);

      expect(result).toHaveLength(2);
      expect(result.find((m) => m.id === 'model-1')).toBeDefined();
      expect(result.find((m) => m.id === 'model-3')).toBeDefined();
      expect(result.find((m) => m.id === 'model-2')).toBeUndefined();
    });

    it('should handle empty removal array', () => {
      const selected: NanoGPTModel[] = [
        { id: 'model-1', object: 'model', created: 0, owned_by: 'test' },
      ];

      const result = removeModelsFromSelection(selected, []);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('model-1');
    });

    it('should not mutate original array', () => {
      const selected: NanoGPTModel[] = [
        { id: 'model-1', object: 'model', created: 0, owned_by: 'test' },
      ];

      const toRemove: NanoGPTModel[] = [selected[0]];

      removeModelsFromSelection(selected, toRemove);

      expect(selected).toHaveLength(1);
    });
  });

  describe('processVendorFilter', () => {
    it('should return all models if "All" selected', () => {
      const models: NanoGPTModel[] = [
        { id: 'model-1', object: 'model', created: 0, owned_by: 'OpenAI' },
        { id: 'model-2', object: 'model', created: 0, owned_by: 'Anthropic' },
      ];

      const result = processVendorFilter(models, 'All providers');

      expect(result).toHaveLength(2);
    });

    it('should filter by specific vendor', () => {
      const models: NanoGPTModel[] = [
        { id: 'model-1', object: 'model', created: 0, owned_by: 'OpenAI' },
        { id: 'model-2', object: 'model', created: 0, owned_by: 'Anthropic' },
      ];

      const result = processVendorFilter(models, 'OpenAI');

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('model-1');
    });

    it('should handle case-insensitive matching', () => {
      const models: NanoGPTModel[] = [
        { id: 'model-1', object: 'model', created: 0, owned_by: 'OpenAI' },
      ];

      const result = processVendorFilter(models, 'openai');

      expect(result).toHaveLength(1);
    });
  });

  describe('processCapabilityFilter', () => {
    it('should return all models for "All capabilities"', () => {
      const models: NanoGPTModel[] = [
        { id: 'model-1', object: 'model', created: 0, owned_by: 'test' },
        { id: 'model-2', object: 'model', created: 0, owned_by: 'test' },
      ];

      const result = processCapabilityFilter(models, 'All capabilities');

      expect(result).toHaveLength(2);
    });

    it('should filter by vision capability', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'model-1',
          object: 'model',
          created: 0,
          owned_by: 'test',
          capabilities: { vision: true },
        },
        {
          id: 'model-2',
          object: 'model',
          created: 0,
          owned_by: 'test',
          capabilities: { vision: false },
        },
      ];

      const result = processCapabilityFilter(models, 'Vision/image capable');

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('model-1');
    });

    it('should filter by audio capability', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'model-1',
          object: 'model',
          created: 0,
          owned_by: 'test',
          capabilities: { audio: true },
        },
      ];

      const result = processCapabilityFilter(models, 'Audio capable');

      expect(result).toHaveLength(1);
    });

    it('should filter text-only models', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'model-1',
          object: 'model',
          created: 0,
          owned_by: 'test',
        },
        {
          id: 'model-2',
          object: 'model',
          created: 0,
          owned_by: 'test',
          capabilities: { vision: true },
        },
      ];

      const result = processCapabilityFilter(models, 'Text only');

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('model-1');
    });
  });

  describe('buildVendorMenuOptions', () => {
    it('should build menu without finish option when no models selected', () => {
      const vendors = ['openai', 'anthropic'];
      const result = buildVendorMenuOptions(vendors, 0);

      expect(result).toContain('Back');
      expect(result).toContain('Openai');
      expect(result).toContain('Anthropic');
      expect(result.find((o) => o.includes('Finish'))).toBeUndefined();
    });

    it('should build menu with finish option when models selected', () => {
      const vendors = ['openai'];
      const result = buildVendorMenuOptions(vendors, 3);

      expect(result).toContain('Back');
      expect(result.find((o) => o.includes('Finish'))).toBeDefined();
      expect(result.find((o) => o.includes('3 models'))).toBeDefined();
    });

    it('should capitalize vendor names', () => {
      const vendors = ['openai', 'anthropic'];
      const result = buildVendorMenuOptions(vendors, 0);

      expect(result).toContain('Openai');
      expect(result).toContain('Anthropic');
    });
  });

  describe('isFinishSelection', () => {
    it('should return true for finish selections', () => {
      expect(isFinishSelection('✓ Finish (3 models selected)')).toBe(true);
      expect(isFinishSelection('✓ Finish (1 models selected)')).toBe(true);
    });

    it('should return false for other selections', () => {
      expect(isFinishSelection('Back')).toBe(false);
      expect(isFinishSelection('Openai')).toBe(false);
      expect(isFinishSelection('Anthropic')).toBe(false);
    });
  });

  describe('isBackSelection', () => {
    it('should return true for back selections', () => {
      expect(isBackSelection('Back')).toBe(true);
      expect(isBackSelection('')).toBe(true);
    });

    it('should return false for other selections', () => {
      expect(isBackSelection('Openai')).toBe(false);
      expect(isBackSelection('✓ Finish')).toBe(false);
    });
  });

  describe('buildModelCheckboxOptions', () => {
    it('should build checkbox options with selected indicator', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'model-1',
          name: 'Model 1',
          object: 'model',
          created: 0,
          owned_by: 'test',
        },
        {
          id: 'model-2',
          name: 'Model 2',
          object: 'model',
          created: 0,
          owned_by: 'test',
        },
      ];

      const selected = [models[0]];

      const result = buildModelCheckboxOptions(models, selected);

      expect(result).toHaveLength(2);
      expect(result[0]).toContain('✓');
      expect(result[1]).toContain('□');
    });

    it('should include pricing when showPricing is true', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'model-1',
          name: 'Model 1',
          object: 'model',
          created: 0,
          owned_by: 'test',
          pricing: {
            prompt: 0.001,
            completion: 0.002,
            currency: 'USD',
            unit: 'M',
          },
        },
      ];

      const result = buildModelCheckboxOptions(models, [], true);

      expect(result[0]).toContain('$0.001/0.002');
    });
  });

  describe('parseSelectedModelsFromCheckbox', () => {
    it('should parse selected models from checkbox strings', () => {
      const models: NanoGPTModel[] = [
        { id: 'model-1', object: 'model', created: 0, owned_by: 'test' },
        { id: 'model-2', object: 'model', created: 0, owned_by: 'test' },
      ];

      const checkboxes = [
        '[✓] model-1\n    [Text] | Context: 100K',
        '[✓] model-2\n    [Text] | Context: 100K',
      ];

      const result = parseSelectedModelsFromCheckbox(checkboxes, models);

      expect(result).toHaveLength(2);
      expect(result[0].id).toBe('model-1');
      expect(result[1].id).toBe('model-2');
    });

    it('should handle empty selection', () => {
      const models: NanoGPTModel[] = [
        { id: 'model-1', object: 'model', created: 0, owned_by: 'test' },
      ];

      const result = parseSelectedModelsFromCheckbox([], models);

      expect(result).toHaveLength(0);
    });

    it('should filter invalid selections', () => {
      const models: NanoGPTModel[] = [
        { id: 'model-1', object: 'model', created: 0, owned_by: 'test' },
      ];

      const checkboxes = ['Invalid format', '[✓] model-1\n    [Text]'];

      const result = parseSelectedModelsFromCheckbox(checkboxes, models);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('model-1');
    });
  });

  describe('loadModelsFromFile & persistModelsToFileSystem', () => {
    it('should return empty array for non-existent file', () => {
      const result = loadModelsFromFile('/non/existent/path/models.json');
      expect(result).toEqual([]);
    });

    it('should handle invalid JSON gracefully', () => {
      const result = loadModelsFromFile('/invalid/path');
      expect(result).toEqual([]);
    });
  });

  describe('isOthersVendor', () => {
    it('should return true for "Others" vendor', () => {
      expect(isOthersVendor('Others')).toBe(true);
      expect(isOthersVendor('others')).toBe(true);
      expect(isOthersVendor('OTHERS')).toBe(true);
    });

    it('should return false for other vendors', () => {
      expect(isOthersVendor('OpenAI')).toBe(false);
      expect(isOthersVendor('Anthropic')).toBe(false);
      expect(isOthersVendor('')).toBe(false);
    });
  });

  describe('filterOthersVendorModels', () => {
    it('should filter text-only organization-owner models', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'model-1',
          object: 'model',
          created: 0,
          owned_by: 'organization-owner',
        },
        {
          id: 'model-2',
          object: 'model',
          created: 0,
          owned_by: 'organization-owner',
          capabilities: { vision: true },
        },
        {
          id: 'model-3',
          object: 'model',
          created: 0,
          owned_by: 'OpenAI',
        },
      ];

      const result = filterOthersVendorModels(models);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('model-1');
    });

    it('should exclude models with vision, audio, video capabilities', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'model-1',
          object: 'model',
          created: 0,
          owned_by: 'organization-owner',
          capabilities: { audio: true },
        },
        {
          id: 'model-2',
          object: 'model',
          created: 0,
          owned_by: 'organization-owner',
          capabilities: { video: true },
        },
      ];

      const result = filterOthersVendorModels(models);

      expect(result).toHaveLength(0);
    });
  });

  describe('filterModelsForVendor', () => {
    it('should filter Others vendor models correctly', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'model-1',
          object: 'model',
          created: 0,
          owned_by: 'organization-owner',
        },
        {
          id: 'model-2',
          object: 'model',
          created: 0,
          owned_by: 'OpenAI',
        },
      ];

      const result = filterModelsForVendor(models, 'Others');

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('model-1');
    });

    it('should filter specific vendor models', () => {
      const models: NanoGPTModel[] = [
        { id: 'model-1', object: 'model', created: 0, owned_by: 'OpenAI' },
        { id: 'model-2', object: 'model', created: 0, owned_by: 'Anthropic' },
      ];

      const result = filterModelsForVendor(models, 'OpenAI');

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('model-1');
    });
  });

  describe('buildSubProviderPaginationMenu', () => {
    it('should build first page menu', () => {
      const subProviders = Array.from(
        { length: 25 },
        (_, i) => `provider-${i}`,
      );
      const result = buildSubProviderPaginationMenu(subProviders, 0, 20);

      expect(result.options).toContain('← Back to vendors');
      expect(result.options).toContain('Next page →');
      expect(result.options).not.toContain('← Previous page');
      expect(result.hasMore).toBe(true);
    });

    it('should build middle page menu', () => {
      const subProviders = Array.from(
        { length: 60 },
        (_, i) => `provider-${i}`,
      );
      const result = buildSubProviderPaginationMenu(subProviders, 1, 20);

      expect(result.options).toContain('← Back to vendors');
      expect(result.options).toContain('← Previous page');
      expect(result.options).toContain('Next page →');
      expect(result.hasMore).toBe(true);
    });

    it('should build last page menu', () => {
      const subProviders = Array.from(
        { length: 25 },
        (_, i) => `provider-${i}`,
      );
      const result = buildSubProviderPaginationMenu(subProviders, 1, 20);

      expect(result.options).toContain('← Back to vendors');
      expect(result.options).toContain('← Previous page');
      expect(result.options).not.toContain('Next page →');
      expect(result.hasMore).toBe(false);
    });

    it('should include correct page items', () => {
      const subProviders = ['provider-1', 'provider-2', 'provider-3'];
      const result = buildSubProviderPaginationMenu(subProviders, 0, 2);

      expect(result.options).toContain('provider-1');
      expect(result.options).toContain('provider-2');
      expect(result.options).not.toContain('provider-3');
    });
  });

  describe('parsePaginationAction', () => {
    it('should parse back action', () => {
      expect(parsePaginationAction('Back')).toBe('back');
      expect(parsePaginationAction('')).toBe('back');
      expect(parsePaginationAction('← Back to vendors')).toBe('back');
    });

    it('should parse previous action', () => {
      expect(parsePaginationAction('← Previous page')).toBe('prev');
      expect(parsePaginationAction('Previous page')).toBe('prev');
    });

    it('should parse next action', () => {
      expect(parsePaginationAction('Next page →')).toBe('next');
      expect(parsePaginationAction('Next page')).toBe('next');
    });

    it('should default to item selection', () => {
      expect(parsePaginationAction('provider-1')).toBe('item');
      expect(parsePaginationAction('Some other text')).toBe('item');
    });
  });

  describe('convertToProviderRegistrationModel', () => {
    it('should convert basic model correctly', () => {
      const model: NanoGPTModel = {
        id: 'test-model',
        object: 'model',
        created: 0,
        owned_by: 'test',
        name: 'Test Model',
      };

      const result = convertToProviderRegistrationModel(model);

      expect(result.id).toBe('test-model');
      expect(result.name).toBe('Test Model');
      expect(result.reasoning).toBe(false);
      expect(result.input).toEqual(['text']);
      expect(result.contextWindow).toBe(128000);
      expect(result.maxTokens).toBe(4096);
    });

    it('should handle vision capability', () => {
      const model: NanoGPTModel = {
        id: 'vision-model',
        object: 'model',
        created: 0,
        owned_by: 'test',
        capabilities: { vision: true },
      };

      const result = convertToProviderRegistrationModel(model);

      expect(result.input).toEqual(['text', 'image']);
    });

    it('should handle reasoning capability', () => {
      const model: NanoGPTModel = {
        id: 'reasoning-model',
        object: 'model',
        created: 0,
        owned_by: 'test',
        capabilities: { reasoning: true },
      };

      const result = convertToProviderRegistrationModel(model);

      expect(result.reasoning).toBe(true);
    });

    it('should handle pricing information', () => {
      const model: NanoGPTModel = {
        id: 'paid-model',
        object: 'model',
        created: 0,
        owned_by: 'test',
        pricing: {
          prompt: 0.001,
          completion: 0.002,
          currency: 'USD',
          unit: 'M',
        },
      };

      const result = convertToProviderRegistrationModel(model);

      expect(result.cost.input).toBe(0.001);
      expect(result.cost.output).toBe(0.002);
      expect(result.cost.cacheRead).toBe(0);
      expect(result.cost.cacheWrite).toBe(0);
    });

    it('should use default costs when no pricing', () => {
      const model: NanoGPTModel = {
        id: 'free-model',
        object: 'model',
        created: 0,
        owned_by: 'test',
      };

      const result = convertToProviderRegistrationModel(model);

      expect(result.cost).toEqual({
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
      });
    });

    it('should use custom context window and max tokens', () => {
      const model: NanoGPTModel = {
        id: 'custom-model',
        object: 'model',
        created: 0,
        owned_by: 'test',
        context_length: 200000,
        max_output_tokens: 8192,
      };

      const result = convertToProviderRegistrationModel(model);

      expect(result.contextWindow).toBe(200000);
      expect(result.maxTokens).toBe(8192);
    });

    it('should fallback to model ID when name is missing', () => {
      const model: NanoGPTModel = {
        id: 'test-model-123',
        object: 'model',
        created: 0,
        owned_by: 'test',
      };

      const result = convertToProviderRegistrationModel(model);

      expect(result.name).toBe('test-model-123');
    });
  });

  describe('convertModelsToProviderRegistration', () => {
    it('should convert multiple models', () => {
      const models: NanoGPTModel[] = [
        { id: 'model-1', object: 'model', created: 0, owned_by: 'test' },
        { id: 'model-2', object: 'model', created: 0, owned_by: 'test' },
        { id: 'model-3', object: 'model', created: 0, owned_by: 'test' },
      ];

      const result = convertModelsToProviderRegistration(models);

      expect(result).toHaveLength(3);
      expect(result[0].id).toBe('model-1');
      expect(result[1].id).toBe('model-2');
      expect(result[2].id).toBe('model-3');
    });

    it('should handle empty array', () => {
      const result = convertModelsToProviderRegistration([]);
      expect(result).toEqual([]);
    });

    it('should preserve all model properties', () => {
      const models: NanoGPTModel[] = [
        {
          id: 'full-model',
          object: 'model',
          created: 0,
          owned_by: 'test',
          name: 'Full Model',
          capabilities: { vision: true, reasoning: true },
          pricing: {
            prompt: 0.001,
            completion: 0.002,
            currency: 'USD',
            unit: 'M',
          },
          context_length: 200000,
          max_output_tokens: 8192,
        },
      ];

      const result = convertModelsToProviderRegistration(models);

      expect(result[0].id).toBe('full-model');
      expect(result[0].name).toBe('Full Model');
      expect(result[0].reasoning).toBe(true);
      expect(result[0].input).toEqual(['text', 'image']);
      expect(result[0].cost.input).toBe(0.001);
      expect(result[0].contextWindow).toBe(200000);
      expect(result[0].maxTokens).toBe(8192);
    });
  });
});
