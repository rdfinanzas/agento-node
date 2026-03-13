/**
 * @agento/agent-core
 *
 * Core de agentes de IA para AgenTo SaaS
 * Basado en el código de Accomplish/OpenCode
 */

// ============================================
// Security - ÚNICA FUENTE DE VERDAD
// ============================================
export {
  SecurityLayerService,
  securityLayer,
  ExecutionMode,
  FULL_MODE_ALLOWED_TOOLS,
  LIMITED_MODE_ALLOWED_TOOLS,
  LIMITED_MODE_BLOCKED_TOOLS,
} from './security';

// ============================================
// Tenant Management
// ============================================
export { TenantManager, tenantManager } from './tenant/TenantManager';
export type { TenantConfig, WorkspaceInfo } from './tenant/TenantManager';

export { WorkspaceManager, workspaceManager } from './tenant/WorkspaceManager';

// ============================================
// Adapters
// ============================================
export { WhatsAppAdapter, whatsAppAdapter } from './adapter/WhatsAppAdapter';
export type {
  WhatsAppContext,
  ConversationMessage,
  AgentResponse,
  WhatsAppAdapterEvents
} from './adapter/WhatsAppAdapter';

export { FullModeAdapter, fullModeAdapter } from './adapter/FullModeAdapter';
export type {
  ExecutionContext,
  ExecutionResult,
  ToolExecution,
  FullModeAdapterEvents,
  PermissionRequestData
} from './adapter/FullModeAdapter';

// StreamParser
export { StreamParser } from './adapter/StreamParser';
export type { StreamParserEvents } from './adapter/StreamParser';

// ============================================
// Types
// ============================================
export type { OpenCodeMessage } from './types/opencode';
export type { PermissionRequest } from './types/permission';
export type { Task, TaskConfig, TaskMessage, TaskResult } from './types/task';

// ============================================
// Utils
// ============================================
export { resolveOpenCodeCli, isCliAvailable, getOpenCodeCommand } from './utils/cli-resolver';
export type { CliInfo } from './utils/cli-resolver';

export {
  generateOpenCodeConfig,
  saveOpenCodeConfig,
  loadOpenCodeConfig,
  generateAndSaveConfig
} from './utils/config-generator';
export type { OpenCodeConfig, AgentConfig, McpServerConfig, TenantConfigInput } from './utils/config-generator';

// ============================================
// Version
// ============================================
export const VERSION = '1.0.0';
