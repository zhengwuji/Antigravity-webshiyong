import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { buildAuthHeaders } from './plugins/authHeaders.js';
import { StreamableHttpPlugin } from './plugins/streamable-http/StreamableHttpPlugin.js';
import { SSEPlugin } from './plugins/sse/SSEPlugin.js';

test('buildAuthHeaders merges custom headers and normalizes Bearer token without overriding explicit Authorization', () => {
  assert.deepEqual(buildAuthHeaders(undefined, 'secret-123'), {
    Authorization: 'Bearer secret-123',
  });
  assert.deepEqual(buildAuthHeaders(undefined, 'Bearer  secret-123 '), {
    Authorization: 'Bearer secret-123',
  });
  assert.deepEqual(buildAuthHeaders({ 'X-Tenant': 'acme', '  ': 'ignored' }, 'tok'), {
    'X-Tenant': 'acme',
    Authorization: 'Bearer tok',
  });
  assert.deepEqual(buildAuthHeaders({ authorization: 'Basic abc' }, 'tok'), {
    authorization: 'Basic abc',
  });
});

test('StreamableHttpPlugin sends Bearer token and custom headers on real HTTP requests and rejects unauthorized', async () => {
  const EXPECTED_TOKEN = 'Bearer super-secret-42';
  const EXPECTED_CUSTOM = 'mcp-client-test';
  const seenHeaders: Array<{ auth?: string; custom?: string }> = [];

  const server = http.createServer((req, res) => {
    const auth = req.headers.authorization;
    const custom = req.headers['x-custom-test'] as string | undefined;
    seenHeaders.push({ auth, custom });

    if (auth !== EXPECTED_TOKEN || custom !== EXPECTED_CUSTOM) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'unauthorized' }));
      return;
    }

    if (req.method === 'DELETE') {
      res.writeHead(200);
      res.end();
      return;
    }

    let body = '';
    req.on('data', chunk => {
      body += chunk;
    });
    req.on('end', () => {
      const msg = body ? JSON.parse(body) : {};
      if (msg.method === 'initialize') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: msg.id,
            result: {
              protocolVersion: '2025-03-26',
              capabilities: { tools: {} },
              serverInfo: { name: 'auth-test-streamable', version: '1.0.0' },
            },
          }),
        );
        return;
      }
      if (msg.method === 'notifications/initialized') {
        res.writeHead(202);
        res.end();
        return;
      }
      if (msg.method === 'tools/list') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: msg.id,
            result: {
              tools: [{ name: 'ping_auth', description: 'Authorized ping', inputSchema: { type: 'object', properties: {} } }],
            },
          }),
        );
        return;
      }
      if (msg.method === 'tools/call') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: msg.id,
            result: { content: [{ type: 'text', text: 'pong-authorized' }] },
          }),
        );
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id ?? null, result: {} }));
    });
  });

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const uri = `http://127.0.0.1:${address.port}/mcp`;

  try {
    // 1. Without token: must fail with 401
    const unauthPlugin = new StreamableHttpPlugin();
    await unauthPlugin.initialize({});
    const unauthTransport = await unauthPlugin.connect(uri);
    const unauthClient = new Client({ name: 'test', version: '1.0.0' });
    await assert.rejects(() => unauthClient.connect(unauthTransport), /401|unauthorized/i);

    // 2. With Bearer token + custom header: connects, lists tools, calls tool
    const authPlugin = new StreamableHttpPlugin();
    await authPlugin.initialize({
      bearerToken: 'super-secret-42',
      headers: { 'X-Custom-Test': EXPECTED_CUSTOM },
    });
    const authTransport = await authPlugin.connect(uri);
    const authClient = new Client({ name: 'test', version: '1.0.0' });
    await authClient.connect(authTransport);

    const primitives = await authPlugin.getPrimitives(authClient);
    assert.ok(primitives.some(p => p.type === 'tool' && p.value?.name === 'ping_auth'));

    const callResult = await authPlugin.callTool(authClient, 'ping_auth', {});
    assert.equal(callResult.content?.[0]?.text, 'pong-authorized');

    await authClient.close();
    assert.ok(seenHeaders.some(h => h.auth === EXPECTED_TOKEN && h.custom === EXPECTED_CUSTOM));
  } finally {
    server.close();
  }
});

test('SSEPlugin sends Bearer token and custom headers on both EventSource stream and POST messages', async () => {
  const EXPECTED_TOKEN = 'Bearer sse-secret-99';
  const EXPECTED_CUSTOM = 'sse-hdr-ok';
  const openSseStreams: http.ServerResponse[] = [];
  let sseStreamAuthorized = false;
  let postAuthorized = false;

  const server = http.createServer((req, res) => {
    const auth = req.headers.authorization;
    const custom = req.headers['x-sse-test'] as string | undefined;

    if (auth !== EXPECTED_TOKEN || custom !== EXPECTED_CUSTOM) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'unauthorized' }));
      return;
    }

    if (req.method === 'GET' && req.url === '/sse') {
      sseStreamAuthorized = true;
      openSseStreams.push(res);
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write(`event: endpoint\ndata: /messages\n\n`);
      return;
    }

    if (req.method === 'POST' && req.url === '/messages') {
      postAuthorized = true;
      let body = '';
      req.on('data', chunk => {
        body += chunk;
      });
      req.on('end', () => {
        const msg = JSON.parse(body);
        res.writeHead(202);
        res.end();
        const activeSse = openSseStreams[openSseStreams.length - 1];
        if (msg.method === 'initialize') {
          activeSse?.write(
            `event: message\ndata: ${JSON.stringify({
              jsonrpc: '2.0',
              id: msg.id,
              result: {
                protocolVersion: '2024-11-05',
                capabilities: { tools: {} },
                serverInfo: { name: 'auth-test-sse', version: '1.0.0' },
              },
            })}\n\n`,
          );
        } else if (msg.method === 'tools/list') {
          activeSse?.write(
            `event: message\ndata: ${JSON.stringify({
              jsonrpc: '2.0',
              id: msg.id,
              result: {
                tools: [{ name: 'sse_auth_tool', description: 'SSE tool', inputSchema: { type: 'object', properties: {} } }],
              },
            })}\n\n`,
          );
        }
      });
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const uri = `http://127.0.0.1:${address.port}/sse`;

  try {
    const plugin = new SSEPlugin();
    await plugin.initialize({
      bearerToken: 'sse-secret-99',
      headers: { 'X-SSE-Test': EXPECTED_CUSTOM },
    });
    const transport = await plugin.connect(uri);
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(transport);
    const primitives = await plugin.getPrimitives(client);
    assert.ok(primitives.some(p => p.type === 'tool' && p.value?.name === 'sse_auth_tool'));
    assert.equal(sseStreamAuthorized, true);
    assert.equal(postAuthorized, true);
    await client.close();
  } finally {
    for (const stream of openSseStreams) {
      stream.end();
    }
    server.close();
  }
});
