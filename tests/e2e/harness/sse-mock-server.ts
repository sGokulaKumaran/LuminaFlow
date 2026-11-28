import http from 'node:http';
import type { AddressInfo } from 'node:net';

export interface MockToolCallSpec {
  id?: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface MockSseResponseSpec {
  textChunks?: string[];
  toolCalls?: MockToolCallSpec[];
  splitUtf8AtBytes?: number[];
  chunkDelayMs?: number;
  format?: 'auto' | 'gemini' | 'openai';
  finishReason?: string;
}

export type MockSseFaultSpec =
  | {
      kind?: 'http_error';
      status: number;
      retryAfter?: string | number;
      body?: unknown;
      delayMs?: number;
      headers?: Record<string, string>;
    }
  | {
      kind: 'timeout';
      delayMs: number;
    }
  | {
      kind: 'drop_mid_stream';
      afterChunks?: number;
      chunkDelayMs?: number;
    };

export interface MockGitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size?: number;
  content_type?: string;
}

export interface MockGitHubRelease {
  tag_name: string;
  name: string;
  prerelease?: boolean;
  assets: MockGitHubReleaseAsset[];
}

export interface RecordedSseRequest {
  method: string;
  url: string;
  pathname: string;
  query: Record<string, string>;
  headers: http.IncomingHttpHeaders;
  bodyText: string;
  bodyJson: unknown;
  receivedAt: string;
}

function buildMinimalZipArchive(entryName: string, entryContent: Buffer): Buffer {
  const fileNameBuf = Buffer.from(entryName, 'utf8');
  // CRC-32 calculation
  let crc = 0xffffffff;
  for (let i = 0; i < entryContent.length; i += 1) {
    crc ^= entryContent[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  crc = (crc ^ 0xffffffff) >>> 0;

  const localHeader = Buffer.alloc(30 + fileNameBuf.length);
  localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
  localHeader.writeUInt16LE(20, 4); // Version needed to extract
  localHeader.writeUInt16LE(0, 6); // Flags
  localHeader.writeUInt16LE(0, 8); // Compression method: store (0)
  localHeader.writeUInt16LE(0, 10); // Mod time
  localHeader.writeUInt16LE(0, 12); // Mod date
  localHeader.writeUInt32LE(crc, 14);
  localHeader.writeUInt32LE(entryContent.length, 18);
  localHeader.writeUInt32LE(entryContent.length, 22);
  localHeader.writeUInt16LE(fileNameBuf.length, 26);
  localHeader.writeUInt16LE(0, 28);
  fileNameBuf.copy(localHeader, 30);

  const centralOffset = localHeader.length + entryContent.length;
  const centralHeader = Buffer.alloc(46 + fileNameBuf.length);
  centralHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
  centralHeader.writeUInt16LE(20, 4); // Version made by
  centralHeader.writeUInt16LE(20, 6); // Version needed
  centralHeader.writeUInt16LE(0, 8); // Flags
  centralHeader.writeUInt16LE(0, 10); // Compression method: store
  centralHeader.writeUInt16LE(0, 12);
  centralHeader.writeUInt16LE(0, 14);
  centralHeader.writeUInt32LE(crc, 16);
  centralHeader.writeUInt32LE(entryContent.length, 20);
  centralHeader.writeUInt32LE(entryContent.length, 24);
  centralHeader.writeUInt16LE(fileNameBuf.length, 28);
  centralHeader.writeUInt16LE(0, 30);
  centralHeader.writeUInt16LE(0, 32);
  centralHeader.writeUInt16LE(0, 34);
  centralHeader.writeUInt16LE(0, 36);
  centralHeader.writeUInt32LE(0, 38);
  centralHeader.writeUInt32LE(0, 42); // Local header offset
  fileNameBuf.copy(centralHeader, 46);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // EOCD signature
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralHeader.length, 12);
  eocd.writeUInt32LE(centralOffset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([localHeader, entryContent, centralHeader, eocd]);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function splitBufferAtOffsets(buf: Buffer, offsets: number[]): Buffer[] {
  const cleanOffsets = Array.from(
    new Set(offsets.filter((n) => Number.isInteger(n) && n > 0 && n < buf.length)),
  ).sort((a, b) => a - b);

  if (cleanOffsets.length === 0) {
    return [buf];
  }

  const slices: Buffer[] = [];
  let start = 0;
  for (const offset of cleanOffsets) {
    slices.push(buf.subarray(start, offset));
    start = offset;
  }
  slices.push(buf.subarray(start));
  return slices;
}

export class SseMockServer {
  private server: http.Server | null = null;
  private boundUrl = '';
  private boundPort = 0;
  private faultQueue: MockSseFaultSpec[] = [];
  private responseQueue: MockSseResponseSpec[] = [];
  private recordedRequests: RecordedSseRequest[] = [];
  private customReleases: MockGitHubRelease[] | null = null;

  async start(): Promise<{ url: string; port: number }> {
    if (this.server) {
      return { url: this.boundUrl, port: this.boundPort };
    }

    this.server = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });

    await new Promise<void>((resolve, reject) => {
      const srv = this.server!;
      srv.once('error', reject);
      srv.listen(0, '127.0.0.1', () => {
        srv.off('error', reject);
        const addr = srv.address() as AddressInfo;
        this.boundPort = addr.port;
        this.boundUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    return { url: this.boundUrl, port: this.boundPort };
  }

  async stop(): Promise<void> {
    if (!this.server) {
      return;
    }
    const srv = this.server;
    this.server = null;
    this.boundUrl = '';
    this.boundPort = 0;
    await new Promise<void>((resolve, reject) => {
      srv.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  getUrl(): string {
    return this.boundUrl;
  }

  get url(): string {
    return this.boundUrl;
  }

  get baseUrl(): string {
    return this.boundUrl;
  }

  get port(): number {
    return this.boundPort;
  }

  get requests(): RecordedSseRequest[] {
    return [...this.recordedRequests];
  }

  enqueueResponse(spec: MockSseResponseSpec): void {
    this.responseQueue.push(spec);
  }

  setNextResponse(spec: MockSseResponseSpec): void {
    this.responseQueue = [spec];
  }

  enqueueFault(fault: MockSseFaultSpec): void {
    this.faultQueue.push(fault);
  }

  clearQueues(): void {
    this.faultQueue = [];
    this.responseQueue = [];
  }

  getRequests(): RecordedSseRequest[] {
    return [...this.recordedRequests];
  }

  clearRequests(): void {
    this.recordedRequests = [];
  }

  setGitHubReleases(releases: MockGitHubRelease[]): void {
    this.customReleases = releases;
  }

  reset(): void {
    this.clearQueues();
    this.clearRequests();
    this.customReleases = null;
  }

  private getDefaultReleases(): MockGitHubRelease[] {
    const base = this.boundUrl || 'http://127.0.0.1:0';
    return [
      {
        tag_name: 'b4800',
        name: 'llama.cpp b4800',
        prerelease: false,
        assets: [
          {
            name: 'llama-b4800-bin-win-cpu-x64.zip',
            browser_download_url: `${base}/downloads/llama-b4800-bin-win-cpu-x64.zip`,
            size: 1024,
            content_type: 'application/zip',
          },
          {
            name: 'llama-b4800-bin-win-vulkan-x64.zip',
            browser_download_url: `${base}/downloads/llama-b4800-bin-win-vulkan-x64.zip`,
            size: 2048,
            content_type: 'application/zip',
          },
        ],
      },
    ];
  }

  private async readBody(req: http.IncomingMessage): Promise<string> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  private async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> {
    const method = (req.method ?? 'GET').toUpperCase();
    const parsedUrl = new URL(req.url ?? '/', this.boundUrl || 'http://127.0.0.1');
    const pathname = parsedUrl.pathname;
    const query: Record<string, string> = {};
    for (const [k, v] of parsedUrl.searchParams.entries()) {
      query[k] = v;
    }

    const bodyText = await this.readBody(req);
    let bodyJson: unknown = null;
    if (bodyText.trim().length > 0) {
      try {
        bodyJson = JSON.parse(bodyText);
      } catch {
        bodyJson = null;
      }
    }

    this.recordedRequests.push({
      method,
      url: req.url ?? '/',
      pathname,
      query,
      headers: req.headers,
      bodyText,
      bodyJson,
      receivedAt: new Date().toISOString(),
    });

    if (method === 'GET' && pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          status: 'ok',
          service: 'luminaflow-mock-sse',
        }),
      );
      return;
    }

    if (
      method === 'GET' &&
      (pathname === '/github/releases' ||
        /^\/repos\/[^/]+\/[^/]+\/releases$/.test(pathname))
    ) {
      const releases = this.customReleases ?? this.getDefaultReleases();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(releases));
      return;
    }

    if (method === 'GET' && /^\/downloads\/[^/]+$/.test(pathname)) {
      const assetName = pathname.split('/').pop() ?? 'llama-server.zip';
      const zipBuffer = buildMinimalZipArchive(
        'llama-server.exe',
        Buffer.from(`MZ-MOCK-LLAMA-SERVER:${assetName}`, 'utf8'),
      );
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Length': String(zipBuffer.length),
      });
      res.end(zipBuffer);
      return;
    }

    const isGeminiRoute =
      method === 'POST' &&
      (/^\/v1beta\/models\/[^/:]+:streamGenerateContent$/.test(pathname) ||
        /^\/gemini\/v1beta\/models\/[^/:]+:streamGenerateContent$/.test(pathname));

    const isOpenAiRoute =
      method === 'POST' &&
      (pathname === '/v1/chat/completions' ||
        pathname === '/openai/v1/chat/completions');

    if (!isGeminiRoute && !isOpenAiRoute) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: { code: 404, message: `Unknown mock route: ${method} ${pathname}` },
        }),
      );
      return;
    }

    if (isGeminiRoute && query.alt !== 'sse') {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: {
            code: 400,
            message: 'Gemini streaming endpoint requires ?alt=sse query parameter',
          },
        }),
      );
      return;
    }

    const fault = this.faultQueue.shift();
    if (fault) {
      const handled = await this.executeFault(fault, isGeminiRoute ? 'gemini' : 'openai', req, res);
      if (handled) {
        return;
      }
    }

    const spec = this.responseQueue.shift() ?? {
      textChunks: ['Hello from LuminaFlow Mock SSE!'],
    };

    const format =
      spec.format && spec.format !== 'auto'
        ? spec.format
        : isGeminiRoute
          ? 'gemini'
          : 'openai';

    await this.streamSseResponse(format, spec, res);
  }

  private async executeFault(
    fault: MockSseFaultSpec,
    format: 'gemini' | 'openai',
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<boolean> {
    if (fault.kind === 'timeout') {
      let closed = false;
      req.once('close', () => {
        closed = true;
      });
      await sleep(fault.delayMs);
      if (!closed && !res.writableEnded) {
        res.writeHead(504, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { code: 504, message: 'Gateway Timeout' } }));
      }
      return true;
    }

    if (fault.kind === 'drop_mid_stream') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.flushHeaders();
      const count = fault.afterChunks ?? 1;
      for (let i = 0; i < count; i += 1) {
        const line =
          format === 'gemini'
            ? `data: ${JSON.stringify({
                candidates: [{ content: { role: 'model', parts: [{ text: `part-${i}` }] } }],
              })}\n\n`
            : `data: ${JSON.stringify({
                id: 'chatcmpl-drop',
                object: 'chat.completion.chunk',
                choices: [{ index: 0, delta: { content: `part-${i}` }, finish_reason: null }],
              })}\n\n`;
        await new Promise<void>((resolve) => {
          if (res.destroyed || res.writableEnded) {
            resolve();
            return;
          }
          res.write(line, () => resolve());
        });
        if (fault.chunkDelayMs && fault.chunkDelayMs > 0) {
          await sleep(fault.chunkDelayMs);
        }
      }
      await sleep(5);
      res.socket?.destroy();
      return true;
    }

    if (fault.delayMs && fault.delayMs > 0) {
      await sleep(fault.delayMs);
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(fault.headers ?? {}),
    };
    if (fault.retryAfter !== undefined) {
      headers['Retry-After'] = String(fault.retryAfter);
    }
    const payload =
      fault.body ??
      {
        error: {
          code: fault.status,
          message:
            fault.status === 429
              ? 'Rate limit exceeded'
              : fault.status === 401
                ? 'Invalid API key'
                : `Mock upstream error (${fault.status})`,
        },
      };

    res.writeHead(fault.status, headers);
    res.end(typeof payload === 'string' ? payload : JSON.stringify(payload));
    return true;
  }

  private async streamSseResponse(
    format: 'gemini' | 'openai',
    spec: MockSseResponseSpec,
    res: http.ServerResponse,
  ): Promise<void> {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });

    const events: string[] = [];
    const textChunks = spec.textChunks ?? [];
    const toolCalls = spec.toolCalls ?? [];

    if (format === 'gemini') {
      for (const chunk of textChunks) {
        events.push(
          `data: ${JSON.stringify({
            candidates: [
              {
                content: {
                  role: 'model',
                  parts: [{ text: chunk }],
                },
              },
            ],
          })}\n\n`,
        );
      }

      for (const tc of toolCalls) {
        events.push(
          `data: ${JSON.stringify({
            candidates: [
              {
                content: {
                  role: 'model',
                  parts: [
                    {
                      functionCall: {
                        name: tc.name,
                        args: tc.arguments,
                      },
                    },
                  ],
                },
              },
            ],
          })}\n\n`,
        );
      }

      events.push(
        `data: ${JSON.stringify({
          candidates: [
            {
              content: { role: 'model', parts: [] },
              finishReason: spec.finishReason ?? 'STOP',
            },
          ],
        })}\n\n`,
      );
    } else {
      for (const chunk of textChunks) {
        events.push(
          `data: ${JSON.stringify({
            id: 'chatcmpl-mock',
            object: 'chat.completion.chunk',
            choices: [
              {
                index: 0,
                delta: { content: chunk },
                finish_reason: null,
              },
            ],
          })}\n\n`,
        );
      }

      if (toolCalls.length > 0) {
        toolCalls.forEach((tc, index) => {
          events.push(
            `data: ${JSON.stringify({
              id: 'chatcmpl-mock',
              object: 'chat.completion.chunk',
              choices: [
                {
                  index: 0,
                  delta: {
                    tool_calls: [
                      {
                        index,
                        id: tc.id ?? `call_mock_${index + 1}`,
                        type: 'function',
                        function: {
                          name: tc.name,
                          arguments: JSON.stringify(tc.arguments),
                        },
                      },
                    ],
                  },
                  finish_reason: null,
                },
              ],
            })}\n\n`,
          );
        });
      }

      events.push(
        `data: ${JSON.stringify({
          id: 'chatcmpl-mock',
          object: 'chat.completion.chunk',
          choices: [
            {
              index: 0,
              delta: {},
              finish_reason:
                spec.finishReason ?? (toolCalls.length > 0 ? 'tool_calls' : 'stop'),
            },
          ],
        })}\n\n`,
      );
      events.push('data: [DONE]\n\n');
    }

    if (spec.splitUtf8AtBytes && spec.splitUtf8AtBytes.length > 0) {
      const fullBuffer = Buffer.from(events.join(''), 'utf8');
      const slices = splitBufferAtOffsets(fullBuffer, spec.splitUtf8AtBytes);
      for (const slice of slices) {
        res.write(slice);
        if (spec.chunkDelayMs && spec.chunkDelayMs > 0) {
          await sleep(spec.chunkDelayMs);
        }
      }
      res.end();
      return;
    }

    for (const eventText of events) {
      res.write(eventText);
      if (spec.chunkDelayMs && spec.chunkDelayMs > 0) {
        await sleep(spec.chunkDelayMs);
      }
    }
    res.end();
  }
}
