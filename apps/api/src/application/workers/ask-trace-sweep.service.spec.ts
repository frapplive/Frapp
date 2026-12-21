import { AskTraceSweepService } from './ask-trace-sweep.service';

describe('AskTraceSweepService', () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
  });

  it('deletes whatever has run out, even with AI switched off on the server', async () => {
    // No AI provider configured, so `isAiEnabled` is false.
    delete process.env.AI_PROVIDER;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.GOOGLE_VERTEX_PROJECT;
    delete process.env.GOOGLE_VERTEX_CREDENTIALS_JSON;
    const traces = { sweep: jest.fn(async () => 1) };
    const service = new AskTraceSweepService(traces as never);
    await service.handleAskTraceSweep();
    expect(traces.sweep).toHaveBeenCalledTimes(1);
    expect(traces.sweep.mock.calls[0]).toEqual([expect.any(Date)]);
  });
});
