# Nano-GPT Provider Extension

A custom AI provider extension for [pi](https://github.com/badlogic/pi) that adds support for [Nano-GPT](https://nano-gpt.com), an AI model gateway providing access to multiple model providers through a unified OpenAI-compatible API.

## Features

- Dynamic model discovery - Fetches available models directly from Nano-GPT API
- `/subscription` - Browse subscription-only models (2000 msg/day, 60K/month)
- `/paid` - Browse pay-as-you-go models
- `/all` - View all available models (subscription + paid)
- OpenAI-compatible API - Seamless integration with pi's streaming
- Multi-provider support - Access OpenAI, Anthropic, Google, xAI, and more
- Interactive model selection - Filter by provider and capability type
- In-memory caching - Reduces API calls during session

## Installation

The extension is installed at `~/.pi/agent/extensions/nano-gpt/`. Pi will automatically load it on startup.

## Configuration

### Environment Variables

```bash
# Required: Your Nano-GPT API key
# Get your API key from https://nano-gpt.com
export NANOGPT_API_KEY=your-api-key-here
```

### Getting an API Key

1. Visit [nano-gpt.com](https://nano-gpt.com)
2. Sign up or log in
3. Navigate to API Keys section
4. Generate a new API key
5. Set `NANOGPT_API_KEY` environment variable

## Nano-GPT Pricing Model

### Subscription Models
- **2000 messages per day**
- **60,000 tokens per month**
- OpenSource models included
- Available via `/subscription` command

### Pay-as-you-go Models
- Pay per token used
- Premium/flagship models
- Available via `/paid` command

## Usage

### 1. Set your API key

```bash
export NANOGPT_API_KEY=sk-nano-...
```

### 2. Start pi

```bash
pi
```

### 3. Use commands to browse and select models

#### View subscription models
```
/subscription
```
Shows all models included in your Nano-GPT subscription (2000 msg/day, 60K/month).
Select a model to add it to your available models list.

#### View pay-as-you-go models
```
/paid
```
Shows paid models available for per-token billing.
Select a model to add it to your available models list.

#### View all models
```
/all
```
Shows all available models (subscription + paid) with filtering.
Select a model to add it to your available models list.

#### Switch between selected models
```
/model
```
After selecting models with `/subscription`, `/paid`, or `/all`, run `/model` to see your selected models and switch between them.

## Model Filtering

All commands support two-step filtering:

1. **Provider Filter** - Choose from:
   - All providers
   - OpenAI
   - Anthropic
   - Google
   - xAI
   - DeepSeek
   - And more...

2. **Capability Filter** - Choose from:
   - All capabilities
   - Text only
   - Vision/image capable
   - Audio capable
   - Video capable
   - Function calling (Tools)
   - Reasoning models

## Model Information Display

Models are displayed with the following format:

```
GPT-4o
    [Vision] [Tools] | $5.00/15.00 per M | Context: 128K
```

- `[Vision]`, `[Audio]`, `[Video]`, `[Tools]`, `[Reasoning]` = Capabilities
- Pricing = Input cost / Output cost (per million tokens)
- For subscription models: "Subscription (2000 msg/day, 60K/month)"
- Context = Context window size in tokens

## Supported Providers

Nano-GPT provides access to models from multiple providers:

- **OpenAI** - GPT-5.2, GPT-4o, GPT-4o-mini, etc.
- **Anthropic** - Claude Opus 4.5, Claude 3.5 Sonnet, etc.
- **Google** - Gemini 3 Flash, Gemini 3 Pro, etc.
- **xAI** - Grok 4, Grok 4.1, etc.
- **DeepSeek** - DeepSeek V3.2, DeepSeek V3.2-thinking, etc.
- **Moonshot** - Kimi K2.5, etc.
- **Zhipu** - GLM 4.6, GLM 4.7, etc.
- **Qwen** - Qwen3 Coder, etc.
- **And more** - Check `/all` for the full list

## API Endpoints

The extension uses the following Nano-GPT API endpoints:

- `/api/subscription/v1/models?detailed=true` - Subscription-only models
- `/api/paid/v1/models?detailed=true` - Pay-as-you-go models
- `/api/v1/models?detailed=true` - Canonical models list (respects account settings)

## API Response Format

Nano-GPT returns model data in this format:

```typescript
{
  "id": "openai/gpt-4o",
  "name": "GPT-4o",
  "object": "model",
  "created": 1234567890,
  "owned_by": "openai",
  "description": "OpenAI's flagship multimodal model",
  "context_length": 128000,
  "max_output_tokens": 4096,
  "capabilities": {
    "vision": true,
    "tool_calling": true,
    "streaming": true,
    "reasoning": false
  },
  "pricing": {
    "prompt": 5.00,
    "completion": 15.00,
    "currency": "USD",
    "unit": "per_million_tokens"
  },
  "icon_url": "/icons/OpenAI.svg",
  "cost_estimate": "$$$",
  "category": "flagship"
}
```

## API Compatibility

This extension uses the OpenAI-compatible `/v1/chat/completions` endpoint provided by Nano-GPT, which means all models work seamlessly with pi's streaming implementation.

## Troubleshooting

### "NANOGPT_API_KEY not set" error

Make sure you've set the environment variable before starting pi:

```bash
export NANOGPT_API_KEY=your-key
pi
```

Or add it to your shell profile (`~/.zshrc`, `~/.bashrc`):

```bash
echo 'export NANOGPT_API_KEY=your-key' >> ~/.zshrc
source ~/.zshrc
```

### "Invalid API key" error

- Verify your API key is correct
- Check that the key is active on [nano-gpt.com](https://nano-gpt.com)
- Ensure you have the necessary subscription/access for the models you're trying to use

### "No models found"

This could mean:
- Your account has no visible models configured
- Your subscription doesn't include any models
- Check your model visibility settings at nano-gpt.com under Settings → Models

### "Rate limit exceeded" error

The API has rate limiting in place. Wait a moment and try again. The extension implements in-memory caching to reduce API calls.

### Extension not loading

- Ensure the extension is in `~/.pi/agent/extensions/nano-gpt/`
- Check that `package.json` has the correct `pi.extensions` configuration
- Restart pi after making changes

## Development

### Modifying the Extension

The extension is located at `~/.pi/agent/extensions/nano-gpt/`. To modify:

1. Edit `index.ts` - Main extension logic
2. Restart pi to reload changes

### Adding Custom Commands

You can add additional commands to filter models by specific criteria:

```typescript
pi.registerCommand("vision", {
  description: "Show vision-capable models",
  handler: async (_args, ctx) => {
    const models = await fetchNanoGPTModels(apiKey, "/api/subscription/v1/models");
    const visionModels = models.filter(m => m.capabilities?.vision);
    // Display and select...
  },
});
```

## Resources

- [Nano-GPT Documentation](https://docs.nano-gpt.com)
- [Nano-GPT Models API](https://docs.nano-gpt.com/api-reference/endpoint/models)
- [Nano-GPT Console](https://nano-gpt.com)
- [Pi Documentation](https://github.com/badlogic/pi-mono)
- [Custom Provider Guide](https://github.com/badlogic/pi-mono/blob/main/packages/coding-agent/docs/custom-provider.md)
