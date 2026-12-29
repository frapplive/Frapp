import Anthropic from '@anthropic-ai/sdk';
import {
  LanguageModelError,
  type AgentLanguageModelRequest,
  type LanguageModelStreamEvent,
  type StructuredLanguageModelRequest,
} from '#domain/adapters/language-model.interface';
import {
  AnthropicLanguageModel,
  type AnthropicMessagesClient,
} from './anthropic-language-model';

const SECRET = 'the treasurer owes $900';

const structured: StructuredLanguageModelRequest = {
  kind: 'structured',
  task: 'minutes.draft',
  model: 'claude-sonnet-5-5',
  system: 'Draft minutes.',
  messages: [{ role: 'user', content: SECRET }],
  maxOutputTokens: 16_000,
  effort: 'medium',
  schema: { type: 'object', properties: { title: { type: 'string' } } },
};

function message(overrides: Record<string, unknown>): Anthropic.Message {
  return {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5-5',
    content: [],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: 100, output_tokens: 20 },
    ...overrides,
  } as unknown as Anthropic.Message;
}

/**
 * `generate` reads every answer over a stream (`finalMessage`); `create` is
 * what the stream was opened with and what it answered.
 */
function streamingClient(create: jest.Mock) {
  return {
    messages: {
      stream: jest.fn((params: unknown, options: unknown) => ({
        finalMessage: () => create(params, options),
      })),
    },
  } as unknown as AnthropicMessagesClient;
}

function clientReturning(reply: Anthropic.Message) {
  const create = jest.fn().mockResolvedValue(reply);
  return { create, model: new AnthropicLanguageModel(streamingClient(create)) };
}

function clientThrowing(error: unknown) {
  const create = jest.fn().mockRejectedValue(error);
  return new AnthropicLanguageModel(streamingClient(create));
}

describe('AnthropicLanguageModel', () => {
  describe('a structured request', () => {
    it('uses structured outputs, the catalog effort, and nothing the model rejects', async () => {
      const { create, model } = clientReturning(
        message({ content: [{ type: 'text', text: '{"title":"Chapter"}' }] }),
      );

      const result = await model.generate(structured);

      const [params] = create.mock.calls[0] as [Record<string, unknown>];
      expect(params).toEqual({
        model: 'claude-sonnet-5-5',
        max_tokens: 16_000,
        system: 'Draft minutes.',
        messages: [{ role: 'user', content: SECRET }],
        output_config: {
          effort: 'medium',
          format: {
            type: 'json_schema',
            // The SDK's transform closes every object, as the provider requires.
            schema: { ...structured.schema, additionalProperties: false },
          },
        },
      });
      // Current Claude models reject each of these.
      for (const key of ['thinking', 'temperature', 'top_p', 'tool_choice']) {
        expect(params).not.toHaveProperty(key);
      }
      expect(result).toEqual({
        outcome: 'completed',
        text: '{"title":"Chapter"}',
        object: { title: 'Chapter' },
        citations: [],
        truncated: false,
        usage: {
          inputTokens: 100,
          outputTokens: 20,
          cachedInputTokens: 0,
          cacheCreationInputTokens: 0,
        },
      });
    });

    it('reports JSON cut off at the ceiling as invalid output, without the text', async () => {
      const { model } = clientReturning(
        message({
          stop_reason: 'max_tokens',
          content: [{ type: 'text', text: `{"title":"${SECRET}` }],
        }),
      );
      const error = await model.generate(structured).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(LanguageModelError);
      expect(error).toMatchObject({
        kind: 'invalid_output',
        // The reply was generated and billed, so the ledger gets its counts.
        details: {
          usage: {
            inputTokens: 100,
            outputTokens: 20,
            cachedInputTokens: 0,
            cacheCreationInputTokens: 0,
          },
        },
      });
      expect(JSON.stringify(error) + (error as Error).message).not.toContain(
        SECRET,
      );
    });

    it('moves the schema keywords structured outputs rejects into descriptions', async () => {
      const { create, model } = clientReturning(
        message({ content: [{ type: 'text', text: '{"title":"Chapter"}' }] }),
      );
      await model.generate({
        ...structured,
        schema: {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          type: 'object',
          properties: {
            title: { type: 'string', minLength: 1, maxLength: 80 },
            items: { type: 'array', items: { type: 'string' }, maxItems: 5 },
          },
          required: ['title', 'items'],
          additionalProperties: false,
        },
      });

      const [params] = create.mock.calls[0] as [
        { output_config: { format: { schema: Record<string, unknown> } } },
      ];
      const sent = params.output_config.format.schema;
      const wire = JSON.stringify(sent);
      for (const keyword of ['$schema', '"minLength"', '"maxItems"']) {
        expect(wire).not.toContain(keyword);
      }
      expect(sent).toMatchObject({
        type: 'object',
        required: ['title', 'items'],
        additionalProperties: false,
        properties: {
          title: { type: 'string', description: expect.any(String) as string },
        },
      });
    });

    it('marks system for prompt caching when cache is true, and leaves user messages unmarked', async () => {
      const { create, model } = clientReturning(
        message({ content: [{ type: 'text', text: '{"title":"Chapter"}' }] }),
      );
      await model.generate({ ...structured, cache: true });

      const [params] = create.mock.calls[0] as [Anthropic.MessageCreateParams];
      expect(params.system).toEqual([
        {
          type: 'text',
          text: 'Draft minutes.',
          cache_control: { type: 'ephemeral' },
        },
      ]);
      expect(params.messages).toEqual([{ role: 'user', content: SECRET }]);
    });

    it('sends a question’s photos as image blocks ahead of its words (#8327)', async () => {
      const { create, model } = clientReturning(
        message({ content: [{ type: 'text', text: '{"title":"A flyer"}' }] }),
      );
      await model.generate({
        ...structured,
        messages: [
          {
            role: 'user',
            content: 'What is this?',
            images: [{ mediaType: 'image/png', data: 'iVBOR' }],
          },
        ],
      });
      const [params] = create.mock.calls[0] as [{ messages: unknown[] }];
      expect(params.messages).toEqual([
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: 'image/png',
                data: 'iVBOR',
              },
            },
            { type: 'text', text: 'What is this?' },
          ],
        },
      ]);
    });
  });

  describe('a round of a tool loop', () => {
    const agent: AgentLanguageModelRequest = {
      kind: 'agent',
      task: 'ask.agent',
      model: 'claude-sonnet-5-5',
      system: 'You are Frapp Intelligence.',
      messages: [
        { role: 'user', content: 'When is formal?' },
        { role: 'assistant', content: 'April 12.' },
        { role: 'user', content: 'What do I owe for it?' },
      ],
      maxOutputTokens: 4000,
      effort: 'medium',
      tools: [
        {
          name: 'search_messages',
          description: 'Finds messages.',
          inputSchema: {
            type: 'object',
            properties: { query: { type: 'string' } },
          },
        },
      ],
      context: [
        {
          id: 'asker',
          title: 'The member asking',
          text: 'The member asking this question is Jordan Lee.',
        },
      ],
      rounds: [],
      cache: true,
    };
    const calling = [
      { type: 'thinking', thinking: '', signature: 'sig' },
      { type: 'text', text: 'Looking.' },
      {
        type: 'tool_use',
        id: 'toolu_1',
        name: 'search_messages',
        input: { query: 'formal dues' },
      },
    ];

    it('offers the tools, puts what Frapp knows ahead of the question, and returns the calls', async () => {
      const { create, model } = clientReturning(
        message({ content: calling, stop_reason: 'tool_use' }),
      );

      const result = await model.generate(agent);

      const [params] = create.mock.calls[0] as [Record<string, unknown>];
      expect(params).toEqual({
        model: 'claude-sonnet-5-5',
        max_tokens: 4000,
        system: [
          {
            type: 'text',
            text: 'You are Frapp Intelligence.',
            cache_control: { type: 'ephemeral' },
          },
        ],
        messages: [
          { role: 'user', content: 'When is formal?' },
          { role: 'assistant', content: 'April 12.' },
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: 'The member asking\nThe member asking this question is Jordan Lee.',
              },
              { type: 'text', text: 'What do I owe for it?' },
            ],
          },
        ],
        tools: [
          {
            name: 'search_messages',
            description: 'Finds messages.',
            input_schema: {
              type: 'object',
              properties: { query: { type: 'string' } },
            },
            // A mark of its own: the first citable result changes the system
            // text, and the tools are what is still the same after it.
            cache_control: { type: 'ephemeral' },
          },
        ],
        output_config: { effort: 'medium' },
      });
      // No forced tool choice, no thinking budget, no sampling parameters.
      expect(params).not.toHaveProperty('tool_choice');
      expect(params).not.toHaveProperty('thinking');
      expect(result).toMatchObject({
        outcome: 'completed',
        toolCalls: [
          {
            id: 'toolu_1',
            name: 'search_messages',
            input: { query: 'formal dues' },
          },
        ],
        replay: calling,
      });
    });

    it('sends a round back as it came, with each source as citable lines, and maps a citation to its source', async () => {
      const { create, model } = clientReturning(
        message({
          content: [
            {
              type: 'text',
              text: 'You owe $450.',
              citations: [
                {
                  type: 'search_result_location',
                  source: 'message:m1',
                  title: '#general',
                  cited_text: 'Sam Park: dues are $450\n',
                  search_result_index: 0,
                  start_block_index: 0,
                  end_block_index: 1,
                },
              ],
            },
          ],
        }),
      );

      const result = await model.generate({
        ...agent,
        rounds: [
          {
            replay: calling,
            results: [
              {
                callId: 'toolu_1',
                sources: [
                  {
                    id: 'message:m1',
                    title: '#general',
                    text: 'Sam Park: dues are $450\n\nSam Park: pay by Friday',
                  },
                ],
                note: 'Showing 2 of 2.',
              },
            ],
          },
        ],
      });

      const [params] = create.mock.calls[0] as [
        { messages: { role: string; content: unknown }[] },
      ];
      expect(params.messages.slice(3)).toEqual([
        // Thinking blocks included: an edited turn is rejected.
        { role: 'assistant', content: calling },
        {
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: 'toolu_1',
              content: [
                {
                  type: 'search_result',
                  source: 'message:m1',
                  title: '#general',
                  // A blank line rides with the line before it, and the
                  // blocks joined are the source's text.
                  content: [
                    { type: 'text', text: 'Sam Park: dues are $450\n\n' },
                    { type: 'text', text: 'Sam Park: pay by Friday' },
                  ],
                  citations: { enabled: true },
                },
              ],
              cache_control: { type: 'ephemeral' },
            },
            // A result is all sources or none (the API refuses a mix), so
            // the note of a result with sources follows the results.
            {
              type: 'text',
              text: "About search_messages's result: Showing 2 of 2.",
            },
          ],
        },
      ]);
      expect(result).toMatchObject({
        outcome: 'completed',
        text: 'You owe $450.',
        toolCalls: [],
        citations: [
          {
            sourceId: 'message:m1',
            quote: 'Sam Park: dues are $450\n',
            at: 'You owe $450.'.length,
          },
        ],
      });
    });

    it('says what the app has to say after a round as a system message, never as the member', async () => {
      const { create, model } = clientReturning(
        message({ content: [{ type: 'text', text: 'ok' }] }),
      );
      const wrote = [{ type: 'text', text: 'Quiet hours start at eleven.' }];
      await model.generate({
        ...agent,
        rounds: [
          {
            replay: calling,
            results: [
              { callId: 'toolu_1', sources: [], note: 'Nothing found.' },
            ],
          },
          { replay: wrote, results: [], appNote: 'From the Frapp app: cite.' },
        ],
      });

      const [params] = create.mock.calls[0] as [
        { messages: { role: string; content: unknown }[] },
      ];
      const sent = params.messages.slice(3);
      expect(sent.map(({ role }) => role)).toEqual([
        'assistant',
        'user',
        'assistant',
        // A system message may not follow the model's own turn, so a round
        // that read nothing gets a turn that says only that.
        'user',
        'system',
      ]);
      expect(sent[2].content).toEqual(wrote);
      expect(sent[4].content).toBe('From the Frapp app: cite.');
      // Nothing the app says is in a user turn, which a member could write.
      expect(JSON.stringify(sent.slice(0, 4))).not.toContain('cite.');
    });

    it('keeps the cache mark on what was last read when an answer is sent back', async () => {
      const { create, model } = clientReturning(
        message({ content: [{ type: 'text', text: 'ok' }] }),
      );
      const read = (id: string) => ({
        replay: [{ type: 'tool_use', id, name: 'roster', input: {} }],
        results: [{ callId: id, sources: [], note: 'Nothing found.' }],
      });
      await model.generate({
        ...agent,
        cache: true,
        rounds: [
          read('toolu_1'),
          read('toolu_2'),
          {
            replay: [{ type: 'text', text: 'Quiet hours start at eleven.' }],
            results: [],
            appNote: 'From the Frapp app: cite.',
          },
        ],
      });

      const [params] = create.mock.calls[0] as [
        { messages: { content: unknown }[] },
      ];
      const marked = params.messages
        .flatMap(({ content }) =>
          Array.isArray(content)
            ? (content as { tool_use_id?: string; cache_control?: unknown }[])
            : [],
        )
        .filter((block) => block.cache_control);
      expect(marked.map((block) => block.tool_use_id)).toEqual(['toolu_2']);
    });

    it('puts a question’s photos after what Frapp knows and before its words (#8327)', async () => {
      const { create, model } = clientReturning(
        message({ content: [{ type: 'text', text: 'ok' }] }),
      );
      const last = { role: 'user' as const, content: 'What do I owe for it?' };
      await model.generate({
        ...agent,
        messages: [
          ...agent.messages.slice(0, -1),
          { ...last, images: [{ mediaType: 'image/jpeg', data: '/9j/' }] },
        ],
      });
      const [params] = create.mock.calls[0] as [
        { messages: { content: unknown }[] },
      ];
      expect(params.messages.at(-1)?.content).toEqual([
        {
          type: 'text',
          text: 'The member asking\nThe member asking this question is Jordan Lee.',
        },
        {
          type: 'image',
          source: { type: 'base64', media_type: 'image/jpeg', data: '/9j/' },
        },
        { type: 'text', text: 'What do I owe for it?' },
      ]);
    });

    it('marks a call that was not run, and never sends an empty result', async () => {
      const { create, model } = clientReturning(message({ content: [] }));

      await model.generate({
        ...agent,
        cache: false,
        rounds: [
          {
            replay: calling,
            results: [
              { callId: 'toolu_1', sources: [], note: null, failed: true },
            ],
          },
        ],
      });

      const [params] = create.mock.calls[0] as [
        { system: unknown; messages: { content: unknown }[] },
      ];
      expect(params.system).toEqual([
        { type: 'text', text: 'You are Frapp Intelligence.' },
      ]);
      expect(params.messages.at(-1)?.content).toEqual([
        {
          type: 'tool_result',
          tool_use_id: 'toolu_1',
          content: [{ type: 'text', text: 'Nothing.' }],
          is_error: true,
        },
      ]);
    });

    it('keeps the note of a result with no sources inside that result', async () => {
      const { create, model } = clientReturning(message({ content: [] }));
      await model.generate({
        ...agent,
        cache: false,
        rounds: [
          {
            replay: calling,
            results: [
              { callId: 'toolu_1', sources: [], note: 'No messages matched.' },
            ],
          },
        ],
      });
      const [params] = create.mock.calls[0] as [
        { messages: { content: unknown }[] },
      ];
      // Nothing follows the result: a note travels outside it only when the
      // result is all sources.
      expect(params.messages.at(-1)?.content).toEqual([
        {
          type: 'tool_result',
          tool_use_id: 'toolu_1',
          content: [{ type: 'text', text: 'No messages matched.' }],
        },
      ]);
    });

    it('takes the tools away for a round that must answer, without forcing a choice', async () => {
      const { create, model } = clientReturning(message({ content: [] }));

      await model.generate({ ...agent, mustAnswer: true });

      const [params] = create.mock.calls[0] as [
        { tool_choice: unknown; tools: unknown[] },
      ];
      expect(params.tool_choice).toEqual({ type: 'none' });
      expect(params.tools).toHaveLength(1);
    });

    it('runs no call from a turn cut off at the ceiling', async () => {
      const { model } = clientReturning(
        message({ content: calling, stop_reason: 'max_tokens' }),
      );

      const result = await model.generate(agent);

      expect(result).toMatchObject({ truncated: true, toolCalls: [] });
    });

    it('runs no call from a turn that never fit its schema', async () => {
      const { model } = clientReturning(
        message({
          content: calling,
          stop_reason: 'schema_enforcement_failed',
        }),
      );

      await expect(model.generate(agent)).rejects.toMatchObject({
        kind: 'invalid_output',
      });
    });
  });

  it('reads nothing from a reply that never fit its schema, and reports what it cost', async () => {
    const { model } = clientReturning(
      message({
        stop_reason: 'schema_enforcement_failed',
        // Whole JSON, and still not to be trusted.
        content: [{ type: 'text', text: '{"title":"Chapter"}' }],
      }),
    );
    await expect(model.generate(structured)).rejects.toMatchObject({
      kind: 'invalid_output',
      details: { usage: { inputTokens: 100, outputTokens: 20 } },
    });
  });

  it('returns a refusal as a result, with what it cost', async () => {
    const { model } = clientReturning(
      message({ stop_reason: 'refusal', stop_details: { category: 'cyber' } }),
    );
    await expect(model.generate(structured)).resolves.toEqual({
      outcome: 'refused',
      category: 'cyber',
      usage: {
        inputTokens: 100,
        outputTokens: 20,
        cachedInputTokens: 0,
        cacheCreationInputTokens: 0,
      },
    });
  });

  it('marks output that hit the ceiling as truncated', async () => {
    const { model } = clientReturning(
      message({
        stop_reason: 'max_tokens',
        content: [{ type: 'text', text: '{"title":"Half"}' }],
      }),
    );
    await expect(model.generate(structured)).resolves.toMatchObject({
      truncated: true,
    });
  });

  it('counts cache writes and reads as input, and reports reads and writes apart', async () => {
    const { model } = clientReturning(
      message({
        content: [{ type: 'text', text: '{}' }],
        usage: {
          input_tokens: 10,
          output_tokens: 5,
          cache_creation_input_tokens: 200,
          cache_read_input_tokens: 3000,
        },
      }),
    );
    await expect(model.generate(structured)).resolves.toMatchObject({
      usage: {
        inputTokens: 3210,
        outputTokens: 5,
        cachedInputTokens: 3000,
        cacheCreationInputTokens: 200,
      },
    });
  });

  it('streams text deltas, then the whole result', async () => {
    const final = message({
      content: [{ type: 'text', text: '{"title":"Chapter"}' }],
    });
    const stream = {
      async *[Symbol.asyncIterator]() {
        await Promise.resolve();
        yield {
          type: 'content_block_delta',
          delta: { type: 'text_delta', text: '{"title":' },
        };
        yield {
          type: 'content_block_delta',
          delta: { type: 'thinking_delta', thinking: 'x' },
        };
        yield {
          type: 'content_block_delta',
          delta: { type: 'text_delta', text: '"Chapter"}' },
        };
      },
      finalMessage: () => Promise.resolve(final),
    };
    const client = {
      messages: { stream: jest.fn().mockReturnValue(stream) },
    } as unknown as AnthropicMessagesClient;

    const events: LanguageModelStreamEvent[] = [];
    for await (const event of new AnthropicLanguageModel(client).stream(
      structured,
    )) {
      events.push(event);
    }

    expect(events).toEqual([
      { type: 'text', delta: '{"title":' },
      { type: 'text', delta: '"Chapter"}' },
      {
        type: 'done',
        result: expect.objectContaining({
          text: '{"title":"Chapter"}',
          object: { title: 'Chapter' },
        }) as unknown,
      },
    ]);
  });

  it('has no embedding model', async () => {
    const { model } = clientReturning(message({}));
    await expect(model.embed()).rejects.toMatchObject({ kind: 'unsupported' });
  });

  describe('a provider error', () => {
    const headers = new Headers({ 'request-id': 'req_123' });
    // A 400 quotes the request back, which is why the message is dropped.
    const body = {
      type: 'error',
      error: { type: 'x', message: `bad: ${SECRET}` },
    };

    it.each([
      [400, 'invalid_request', false],
      [401, 'auth', false],
      [403, 'auth', false],
      [404, 'invalid_request', false],
      [422, 'invalid_request', false],
      [429, 'rate_limited', true],
      [500, 'overloaded', true],
      [529, 'overloaded', true],
    ])('maps HTTP %i to %s', async (status, kind, retryable) => {
      const sdkError = Anthropic.APIError.generate(
        status,
        body,
        `bad: ${SECRET}`,
        headers,
      );
      const error = await clientThrowing(sdkError)
        .generate(structured)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(LanguageModelError);
      expect(error).toMatchObject({
        kind,
        retryable,
        provider: 'anthropic',
        details: { status, requestId: 'req_123' },
      });
    });

    it('keeps nothing the provider said', async () => {
      const sdkError = Anthropic.APIError.generate(
        400,
        body,
        `bad: ${SECRET}`,
        headers,
      );
      const error = (await clientThrowing(sdkError)
        .generate(structured)
        .catch((e: unknown) => e)) as LanguageModelError;

      expect(error.message).toBe(
        'AI provider call failed: invalid_request (status 400)',
      );
      expect(error.cause).toBeUndefined();
      expect(JSON.stringify(error) + String(error.stack)).not.toContain(SECRET);
    });

    it('maps a dropped connection, a timeout and an abort', async () => {
      await expect(
        clientThrowing(
          new Anthropic.APIConnectionError({ message: 'x' }),
        ).generate(structured),
      ).rejects.toMatchObject({ kind: 'connection', retryable: true });
      await expect(
        clientThrowing(new Anthropic.APIConnectionTimeoutError()).generate(
          structured,
        ),
      ).rejects.toMatchObject({ kind: 'timeout', retryable: true });
      await expect(
        clientThrowing(new Anthropic.APIUserAbortError()).generate(structured),
      ).rejects.toMatchObject({ kind: 'aborted', retryable: false });
    });

    it.each([
      ['overloaded_error', 'overloaded', true],
      ['rate_limit_error', 'rate_limited', true],
      ['api_error', 'overloaded', true],
      ['invalid_request_error', 'invalid_request', false],
    ])(
      'maps a %s that arrives inside a stream, where there is no status',
      async (type, kind, retryable) => {
        // What the SDK throws for an `error` event after a 200 has begun.
        const sdkError = new Anthropic.APIError(
          undefined,
          { type: 'error', error: { type, message: `bad: ${SECRET}` } },
          undefined,
          undefined,
          type as InstanceType<typeof Anthropic.APIError>['type'],
        );
        const error = await clientThrowing(sdkError)
          .generate(structured)
          .catch((e: unknown) => e);
        expect(error).toMatchObject({ kind, retryable });
        expect((error as Error).message).not.toContain(SECRET);
      },
    );

    it('replaces anything else with an unknown failure', async () => {
      const error = await clientThrowing(new TypeError(`cannot read ${SECRET}`))
        .generate(structured)
        .catch((e: unknown) => e);
      expect(error).toMatchObject({ kind: 'unknown' });
      expect((error as Error).message).not.toContain(SECRET);
    });
  });
});
