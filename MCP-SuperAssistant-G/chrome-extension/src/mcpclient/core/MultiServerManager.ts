import { McpClient } from './McpClient.js';
import type { TransportType } from '../types/plugin.js';
import { createLogger } from '@extension/shared/lib/logger';

const logger = createLogger('MultiServerManager');

export interface AggregatedServerProfile {
  id: string;
  name: string;
  uri: string;
  connectionType: TransportType;
  bearerToken?: string;
  headers?: Record<string, string>;
  enabled?: boolean;
  alias?: string;
}

export interface AggregatedServerStatus {
  id: string;
  name: string;
  alias: string;
  uri: string;
  connected: boolean;
  toolCount: number;
  error?: string;
}

interface ManagedServerEntry {
  profile: AggregatedServerProfile;
  alias: string;
  signature: string;
  client: McpClient;
  connected: boolean;
  toolCount: number;
  error?: string;
}

interface ToolRoute {
  serverId: string;
  originalToolName: string;
}

export function sanitizeServerAlias(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function profileSignature(p: AggregatedServerProfile): string {
  const sortedHeaders = p.headers
    ? Object.entries(p.headers)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}:${v}`)
        .join('|')
    : '';
  return `${p.uri}||${p.connectionType}||${p.bearerToken || ''}||${sortedHeaders}||${p.alias || p.name}`;
}

export class MultiServerManager {
  private servers = new Map<string, ManagedServerEntry>();
  private toolRoutes = new Map<string, ToolRoute>();

  /**
   * Synchronize active secondary MCP server connections with saved profiles.
   * Profiles with `enabled: true` whose URI differs from `primaryUri` are connected concurrently.
   */
  async syncProfiles(
    profiles: AggregatedServerProfile[],
    primaryUri?: string,
  ): Promise<AggregatedServerStatus[]> {
    const normalizedPrimary = (primaryUri || '').trim();
    const desired = profiles.filter(
      p => p.enabled === true && p.uri.trim() && p.uri.trim() !== normalizedPrimary,
    );
    const desiredIds = new Set(desired.map(p => p.id));

    // Disconnect and remove profiles no longer enabled
    for (const [id, entry] of [...this.servers.entries()]) {
      if (!desiredIds.has(id)) {
        try {
          await entry.client.disconnect();
        } catch {
          // Best-effort cleanup
        }
        this.servers.delete(id);
      }
    }

    // Build deduplicated aliases
    const usedAliases = new Set<string>();
    const allocateAlias = (p: AggregatedServerProfile): string => {
      const base = sanitizeServerAlias(p.alias || p.name, `srv_${p.id.slice(-4)}`);
      let candidate = base;
      let suffix = 2;
      while (usedAliases.has(candidate)) {
        candidate = `${base}_${suffix++}`;
      }
      usedAliases.add(candidate);
      return candidate;
    };

    // Connect/reconnect all desired secondary servers concurrently
    await Promise.allSettled(
      desired.map(async profile => {
        const alias = allocateAlias(profile);
        const sig = profileSignature(profile);
        const existing = this.servers.get(profile.id);
        if (existing && existing.signature === sig && existing.client.isConnected()) {
          existing.alias = alias;
          existing.connected = true;
          existing.error = undefined;
          return;
        }

        if (existing) {
          try {
            await existing.client.disconnect();
          } catch {
            // Ignore cleanup errors
          }
        }

        const client = new McpClient();
        await client.initialize();
        const entry: ManagedServerEntry = {
          profile,
          alias,
          signature: sig,
          client,
          connected: false,
          toolCount: 0,
        };
        this.servers.set(profile.id, entry);

        try {
          await client.connect({
            uri: profile.uri,
            type: profile.connectionType,
            config: {
              ...(profile.bearerToken ? { bearerToken: profile.bearerToken } : {}),
              ...(profile.headers && Object.keys(profile.headers).length > 0 ? { headers: profile.headers } : {}),
            },
          });
          entry.connected = client.isConnected();
          entry.error = undefined;
          logger.debug(`[MultiServerManager] Connected secondary server "${profile.name}" (${alias})`);
        } catch (err) {
          entry.connected = false;
          entry.error = err instanceof Error ? err.message : String(err);
          logger.warn(`[MultiServerManager] Failed to connect secondary server "${profile.name}": ${entry.error}`);
        }
      }),
    );

    return this.getStatuses();
  }

  /**
   * Fetch and normalize tools from all connected secondary servers, prefixing each with `<alias>.`
   * and recording its routing target.
   */
  async getAggregatedTools(forceRefresh = false): Promise<any[]> {
    this.toolRoutes.clear();
    const allTools: any[] = [];

    await Promise.allSettled(
      [...this.servers.values()].map(async entry => {
        if (!entry.client.isConnected()) {
          entry.connected = false;
          entry.toolCount = 0;
          return;
        }
        try {
          const response = await entry.client.getPrimitives(forceRefresh);
          const prefix = `${entry.alias}.`;
          entry.toolCount = response.tools.length;
          entry.connected = true;
          entry.error = undefined;
          for (const tool of response.tools) {
            const originalName = tool.name;
            const exposedName = originalName.startsWith(prefix) ? originalName : `${prefix}${originalName}`;
            this.toolRoutes.set(exposedName, {
              serverId: entry.profile.id,
              originalToolName: originalName,
            });
            const rawSchema = (tool as any).inputSchema || (tool as any).input_schema || {};
            allTools.push({
              name: exposedName,
              description: tool.description || '',
              input_schema: rawSchema,
              schema: JSON.stringify(rawSchema),
            });
          }
        } catch (err) {
          entry.error = err instanceof Error ? err.message : String(err);
          logger.warn(`[MultiServerManager] Failed to list tools from "${entry.profile.name}": ${entry.error}`);
        }
      }),
    );

    return allTools;
  }

  hasTool(toolName: string): boolean {
    return this.toolRoutes.has(toolName);
  }

  async callTool(
    toolName: string,
    args: Record<string, any>,
    adapterName?: string,
    options?: { signal?: AbortSignal },
  ): Promise<any> {
    const route = this.toolRoutes.get(toolName);
    if (!route) {
      throw new Error(`Aggregated tool route not found: ${toolName}`);
    }
    const entry = this.servers.get(route.serverId);
    if (!entry) {
      throw new Error(`Secondary MCP server unavailable for tool: ${toolName}`);
    }
    if (!entry.client.isConnected()) {
      await entry.client.connect({
        uri: entry.profile.uri,
        type: entry.profile.connectionType,
        config: {
          ...(entry.profile.bearerToken ? { bearerToken: entry.profile.bearerToken } : {}),
          ...(entry.profile.headers && Object.keys(entry.profile.headers).length > 0
            ? { headers: entry.profile.headers }
            : {}),
        },
      });
      entry.connected = entry.client.isConnected();
    }
    return entry.client.callTool(route.originalToolName, args, adapterName, options);
  }

  getStatuses(): AggregatedServerStatus[] {
    return [...this.servers.values()].map(entry => ({
      id: entry.profile.id,
      name: entry.profile.name,
      alias: entry.alias,
      uri: entry.profile.uri,
      connected: entry.client.isConnected(),
      toolCount: entry.toolCount,
      error: entry.error,
    }));
  }

  async disconnectAll(): Promise<void> {
    await Promise.allSettled([...this.servers.values()].map(entry => entry.client.disconnect()));
    this.servers.clear();
    this.toolRoutes.clear();
  }
}
