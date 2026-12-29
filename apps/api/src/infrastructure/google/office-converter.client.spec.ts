import { OfficeConverterClient } from './office-converter.client';

const URL = 'https://frapp-office-abc.a.run.app';

describe('OfficeConverterClient (#3889)', () => {
  const fetchMock = jest.fn();
  const client = new OfficeConverterClient(URL);
  const file = new Uint8Array([1, 2]);
  const service = process.env.K_SERVICE;

  beforeEach(() => {
    fetchMock.mockReset();
    jest.spyOn(global, 'fetch').mockImplementation(fetchMock);
    delete process.env.K_SERVICE;
  });
  afterEach(() => {
    jest.restoreAllMocks();
    if (service === undefined) delete process.env.K_SERVICE;
    else process.env.K_SERVICE = service;
  });

  it('sends the bytes and their type, and returns the PDF', async () => {
    fetchMock.mockResolvedValue(new Response(new Uint8Array([7])));
    await expect(client.convert(file, 'xlsx')).resolves.toEqual(
      new Uint8Array([7]),
    );
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${URL}/convert`);
    expect(init.headers).toEqual({
      'Content-Type': 'application/octet-stream',
      'X-File-Type': 'xlsx',
    });
    expect(init.body).toEqual(file);
  });

  it('on Cloud Run, proves who it is with a token for this address alone', async () => {
    process.env.K_SERVICE = 'frapp-api';
    fetchMock
      .mockResolvedValueOnce(new Response('the-token\n'))
      .mockResolvedValueOnce(new Response(new Uint8Array([7])));
    await client.convert(file, 'docx');
    const [[identity, asked], [, sent]] = fetchMock.mock.calls as [
      string,
      RequestInit,
    ][];
    expect(identity).toMatch(
      /^http:\/\/metadata\.google\.internal\/.*\/identity\?audience=https%3A%2F%2Ffrapp-office-abc\.a\.run\.app$/,
    );
    expect(asked.headers).toEqual({ 'Metadata-Flavor': 'Google' });
    expect(sent.headers).toMatchObject({ Authorization: 'Bearer the-token' });
  });

  it('is null for a file that never converts, and throws for anything worth asking again', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('{"reason":"unreadable"}', { status: 422 }),
    );
    await expect(client.convert(file, 'docx')).resolves.toBeNull();
    for (const status of [401, 429, 500, 503]) {
      fetchMock.mockResolvedValueOnce(new Response('', { status }));
      await expect(client.convert(file, 'docx')).rejects.toThrow(`${status}`);
    }
  });
});
