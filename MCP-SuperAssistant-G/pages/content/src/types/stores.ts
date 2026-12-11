export interface GlobalSettings {
  theme: 'light' | 'dark' | 'system';
  autoSubmit: boolean;
  debugMode: boolean;
  sidebarWidth: number;
  isPushMode: boolean;
  language: string;
  notifications: boolean;
}

export type ConnectionType = 'sse' | 'websocket' | 'streamable-http';

export interface ServerProfile {
  id: string;
  name: string;
  uri: string;
  connectionType: ConnectionType;
  bearerToken?: string;
  headers?: Record<string, string>;
  /** When true, connect simultaneously alongside the primary server and prefix its tools with alias. */
  enabled?: boolean;
  /** Tool namespace prefix for simultaneous multi-server aggregation. */
  alias?: string;
}

export interface ServerConfig {
  uri: string;
  connectionType: ConnectionType;
  timeout: number;
  retryAttempts: number;
  retryDelay: number;
  bearerToken?: string;
  headers?: Record<string, string>;
  profiles?: ServerProfile[];
  activeProfileId?: string;
}

export type ConnectionStatus = 'connected' | 'disconnected' | 'connecting' | 'error' | 'reconnecting';

export interface Tool {
  name: string;
  description: string;
  // Legacy field used in some UI components
  schema?: any;
  // Newer field preferred going forward
  input_schema: any; // Keeping 'any' as per original spec, can be refined later
}

export interface DetectedTool {
  name: string;
  parameters: Record<string, any>;
  source: string;
  confidence: number;
}

export interface ToolExecution {
  id: string;
  toolName: string;
  parameters: Record<string, any>;
  result: any; // Keeping 'any' as per original spec for broad compatibility
  timestamp: number;
  status: 'pending' | 'success' | 'error';
  error?: string;
}

export interface SidebarState {
  isVisible: boolean;
  isMinimized: boolean;
  position: 'left' | 'right';
  width: number;
}

export interface UserPreferences {
  autoSubmit: boolean;
  autoInsert: boolean;  // New automation field
  autoExecute: boolean; // New automation field
  autoInsertDelay: number;  // Delay in seconds for auto insert
  autoSubmitDelay: number;  // Delay in seconds for auto submit
  autoExecuteDelay: number; // Delay in seconds for auto execute
  notifications: boolean;
  theme: 'light' | 'dark' | 'system';
  language: string;
  isPushMode: boolean;
  sidebarWidth: number;
  isMinimized: boolean;
  customInstructions: string;
  customInstructionsEnabled: boolean;
  promptMode: 'full' | 'compact'; // Instruction generator to use; default 'compact'
  autoDiscovery: boolean; // Auto-run tool_lookup/get_tool_schema even if autoExecute off; default true
  useRtkWithWebCodex: boolean; // Opt-in RTK guidance for WebCodex projects; default false
  toolOutputMaxChars?: number; // Smart head+tail truncation threshold for chat results (0 = off; default 16000)
  autoExecutePolicy?: 'all' | 'readonly-only'; // Tiered auto-execute safety policy; default 'readonly-only'
  dangerousCommandGuard?: boolean; // Intercept destructive shell/write commands in auto-execute; default true
  customDangerousPatterns?: string; // Optional newline-separated regex patterns for dangerous command guard
  humanizeAutoSubmit?: boolean; // Add human-like random jitter when autoSubmitDelay > 0; default true
  maxAutoSubmitRounds?: number; // Circuit breaker pausing consecutive auto-submits (0 = off; default 12)
  periodicReminderInterval?: number; // Auto-append compact anti-amnesia reminder every N auto tool rounds (0 = off)
  keyboardShortcutsEnabled?: boolean; // Enable Alt+I / Alt+R / Alt+X shortcuts; default true
}

export interface Notification {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message: string;
  timestamp: number;
  duration?: number; // Optional duration in milliseconds
}
