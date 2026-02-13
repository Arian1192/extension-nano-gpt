# Nano-GPT Extension for Pi

An extension for [pi](https://github.com/badlogic/pi) that adds support for [Nano-GPT](https://nano-gpt.com), an AI model gateway providing access to multiple model providers through a unified OpenAI-compatible API.

## Features

- **Dynamic model discovery** - Fetches available models directly from Nano-GPT API
- **`/subscription`** - Browse subscription models organized by vendor (2000 msg/day, 60K/month)
- **`/paid`** - Browse pay-as-you-go models
- **`/all`** - View all available models (subscription + paid)
- **Multi-model selection** - Select multiple models and switch between them with `/model`
- **Persistent selections** - Selected models are saved in `~/.pi/agent/models.json`
- **OpenAI-compatible API** - Seamless integration with pi's streaming
- **Multi-provider support** - Access OpenAI, Anthropic, Google, xAI, DeepSeek, and more
- **Interactive filtering** - Filter models by provider and capability type
- **In-memory caching** - Reduces API calls during session

## Installation

### Option 1: Clone to extensions directory

```bash
cd ~/.pi/agent/extensions
git clone https://github.com/YOUR_USERNAME/nano-gpt.git
cd nano-gpt
npm install
```

### Option 2: Manual installation

Copy the extension files to `~/.pi/agent/extensions/nano-gpt/`:

```
~/.pi/agent/extensions/nano-gpt/
├── index.ts
├── package.json
├── package-lock.json
└── README.md
```

Then install dependencies:

```bash
cd ~/.pi/agent/extensions/nano-gpt
npm install
```

Pi will automatically load the extension on startup.

## Configuration

### Environment Variable

```bash
export NANOGPT_API_KEY=your-api-key-here
```

Add it to your shell profile for persistence:

```bash
echo 'export NANOGPT_API_KEY=your-key' >> ~/.zshrc
source ~/.zshrc
```

### Getting an API Key

1. Visit [nano-gpt.com](https://nano-gpt.com)
2. Sign up or log in
3. Navigate to API Keys section
4. Generate a new API key

## Usage

### 1. Set your API key

```bash
export NANOGPT_API_KEY=sk-nano-...
```

### 2. Start pi

```bash
pi
```

### 3. Browse and select models

#### Subscription models (included in plan)

```
/subscription
```

Shows subscription vendors with 2000 messages/day and 60K tokens/month. Select a vendor to see its models, then select models to add to your available list.

#### Pay-as-you-go models

```
/paid
```

Shows paid models available for per-token billing. Filter by provider and capability, then select models to add.

#### All models

```
/all
```

Shows all available models (subscription + paid) with filtering options.

### 4. Switch between selected models

```
/model
```

After selecting models with `/subscription`, `/paid`, or `/all`, use `/model` to see your selected models and switch between them.

## Model Filtering

All commands support interactive filtering:

1. **Provider Filter** - Filter by model provider:
   - OpenAI, Anthropic, Google, xAI, DeepSeek, Moonshot, Zhipu, Qwen, and more

2. **Capability Filter** - Filter by model capabilities:
   - Text only
   - Vision/Image capable
   - Audio capable
   - Video capable
   - Function calling (Tools)
   - Reasoning models

## Model Information Display

Models are displayed with detailed information:

```
GPT-4o
    [Vision] [Tools] | $5.00/15.00 per M | Context: 128K
```

- `[Vision]`, `[Audio]`, `[Video]`, `[Tools]`, `[Reasoning]` - Model capabilities
- Pricing - Input/output cost per million tokens
- Context - Context window size in tokens
- Subscription models show "Free with subscription (2000 msg/day, 60K/month)"

## Supported Providers

Nano-GPT provides access to models from multiple providers:

| Provider | Example Models |
|----------|----------------|
| OpenAI | GPT-4o, GPT-4o-mini, o1, o3 |
| Anthropic | Claude Opus 4.5, Claude 3.5 Sonnet |
| Google | Gemini 2.5 Pro, Gemini 2.5 Flash |
| xAI | Grok 2, Grok 2 Vision |
| DeepSeek | DeepSeek V3, DeepSeek R1 |
| Moonshot | Kimi K2 |
| Zhipu | GLM 4, GLM 4V |
| Qwen | Qwen 2.5, Qwen Coder |
| And more... | Check `/all` for the full list |

## Technical Details

### API Endpoints Used

- `/api/subscription/v1/models?detailed=true` - Subscription-only models
- `/api/explore/subscription` - Subscription vendors listing
- `/api/paid/v1/models?detailed=true` - Pay-as-you-go models
- `/api/v1/models?detailed=true` - Canonical models list

### Model Persistence

Selected models are persisted in `~/.pi/agent/models.json` and automatically loaded on startup. The extension registers these models with pi's provider system.

### API Response Format

Nano-GPT returns enhanced model data:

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
    "audio": false,
    "video": false,
    "tool_calling": true,
    "streaming": true,
    "reasoning": false
  },
  "pricing": {
    "prompt": 5.0,
    "completion": 15.0,
    "currency": "USD",
    "unit": "per_million_tokens"
  }
}
```

## Troubleshooting

### API key not working
- Verify your API key at [nano-gpt.com](https://nano-gpt.com)
- Ensure you have the necessary subscription/access for the models

### No models found
- Your account may not have any models configured
- Check your model visibility settings at nano-gpt.com

### Extension not loading
- Verify the extension is in `~/.pi/agent/extensions/nano-gpt/`
- Check that `package.json` has the correct `pi.extensions` configuration
- Ensure dependencies are installed (`npm install`)
- Restart pi after making changes

## Development

### Project Structure

```
nano-gpt/
├── index.ts              # Main extension code
├── index.test.ts         # Unit tests
├── integration.test.ts   # Integration tests
├── package.json          # Dependencies and pi config
├── vitest.config.ts      # Test configuration
└── README.md             # This file
```

### Running Tests

```bash
npm test              # Run tests once
npm run test:watch    # Run tests in watch mode
npm run test:coverage # Run with coverage report
```

### Modifying the Extension

1. Edit `index.ts` with your changes
2. Run tests to verify: `npm test`
3. Restart pi or use `/reload` to reload extensions

## License

MIT

## Resources

- [Nano-GPT Documentation](https://docs.nano-gpt.com)
- [Nano-GPT Models API](https://docs.nano-gpt.com/api-reference/endpoint/models)
- [Nano-GPT Console](https://nano-gpt.com)
- [Pi Documentation](https://github.com/badlogic/pi)
- [Custom Provider Guide](https://github.com/badlogic/pi/blob/main/packages/coding-agent/docs/custom-provider.md)
