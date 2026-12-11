import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import { MultiServerManager } from './MultiServerManager.js';

function startMockStreamableServer(opts: {
  token?: string;
  tools: Array<{ name: string; replyPrefix: string }>;
}) {
  const server = http.createServer((req, res) => {
    if (opts.token && req.headers.authorization !== `Bearer ${opts.token}`) {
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
    req.on('data', c => (body += c));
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
              serverInfo: { name: 'mock-multi', version: '1.0.0' },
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
              tools: opts.tools.map(t => ({
                name: t.name,
                description: `Tool ${t.name}`,
                inputSchema: { type: 'object', properties: { q: { type: 'string' } } },
              })),
            },
          }),
        );
        return;
      }
      if (msg.method === 'tools/call') {
        const match = opts.tools.find(t => t.name === msg.params?.name);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: msg.id,
            result: {
              content: [
                {
                  type: 'text',
                  text: `${match?.replyPrefix || 'UNKNOWN'}:${msg.params?.arguments?.q || ''}`,
                },
              ],
            },
          }),
        );
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id ?? null, result: {} }));
    });
  });

  return new Promise<{ uri: string; close: () => void }>(resolve => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      assert(addr && typeof addr === 'object');
      resolve({
        uri: `http://127.0.0.1:${addr.port}/mcp`,
        close: () => server.close(),
      });
    });
  });
}

test('MultiServerManager concurrently connects 2 authenticated MCP servers, prefixes tools, and routes calls', async () => {
  const srvA = await startMockStreamableServer({
    token: 'tok-alpha',
    tools: [{ name: 'search', replyPrefix: 'ALPHA' }],
  });
  const srvB = await startMockStreamableServer({
    token: 'tok-beta',
    tools: [{ name: 'search', replyPrefix: 'BETA' }],
  });

  const mgr = new MultiServerManager();
  try {
    const statuses = await mgr.syncProfiles(
      [
        {
          id: 'srv_a',
          name: 'Docs Alpha',
          uri: srvA.uri,
          connectionType: 'streamable-http',
          bearerToken: 'tok-alpha',
          enabled: true,
        },
        {
          id: 'srv_b',
          name: 'GitHub Beta',
          uri: srvB.uri,
          connectionType: 'streamable-http',
          bearerToken: 'tok-beta',
          enabled: true,
        },
      ],
      'http://127.0.0.1:3006/sse',
    );

    assert.equal(statuses.length, 2);
    assert.ok(statuses.every(s => s.connected), `Expected both servers connected: ${JSON.stringify(statuses)}`);

    const tools = await mgr.getAggregatedTools(true);
    const names = tools.map(t => t.name).sort();
    assert.deepEqual(names, ['docs_alpha.search', 'github_beta.search']);

    assert.equal(mgr.hasTool('docs_alpha.search'), true);
    assert.equal(mgr.hasTool('github_beta.search'), true);

    const [resA, resB] = await Promise.all([
      mgr.callTool('docs_alpha.search', { q: 'hello' }),
      mgr.callTool('github_beta.search', { q: 'world' }),
    ]);
    assert.equal(resA.content?.[0]?.text, 'ALPHA:hello');
    assert.equal(resB.content?.[0]?.text, 'BETA:world');
  } finally {
    await mgr.disconnectAll();
    srvA.close();
    srvB.close();
  }
});
