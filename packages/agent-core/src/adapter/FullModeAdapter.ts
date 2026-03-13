/**
 * FullModeAdapter - Adaptador para ejecución en modo FULL de Accomplish
 *
 * Ejecuta OpenCode CLI con TODAS las herramientas disponibles (bash, write, edit, etc.)
 * Similar a Accomplish original, integrado con la infraestructura multi-tenant.
 *
 * Herramientas disponibles en modo FULL:
 * - bash, write, edit, read, glob, grep, list
 * - webfetch, websearch
 * - execute_code (Python, JavaScript)
 * - excel_read, excel_write
 * - sheets_read, sheets_write
 * - knowledge_query (RAG)
 */

import { EventEmitter } from 'events';
import * as pty from 'node-pty';
import * as fs from 'fs';
import * as path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { TenantManager, TenantConfig } from '../tenant/TenantManager';
import { WorkspaceManager } from '../tenant/WorkspaceManager';
import { SecurityLayerService, ExecutionMode, securityLayer, FULL_MODE_ALLOWED_TOOLS } from '../security';

// ============================================
// Interfaces
// ============================================

export interface ExecutionContext {
  tenantId: string;
  taskId: string;
  workspacePath: string;
  sessionId?: string;
  conversationHistory?: ConversationMessage[];
  metadata?: Record<string, any>;
}

export interface ConversationMessage {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  timestamp?: string;
  toolName?: string;
  toolInput?: any;
  toolOutput?: any;
}

export interface ExecutionResult {
  success: boolean;
  content: string;
  sessionId?: string;
  tokensUsed?: number;
  executionTime: number;
  toolsUsed?: ToolExecution[];
  messages: ConversationMessage[];
  error?: string;
}

export interface ToolExecution {
  toolName: string;
  input: any;
  output?: any;
  status: 'started' | 'completed' | 'failed';
  duration?: number;
  timestamp: Date;
}

export interface FullModeAdapterEvents {
  'message': [ConversationMessage];
  'tool-start': [string, any];
  'tool-complete': [string, any, any];
  'tool-error': [string, any, Error];
  'progress': [{ step: string; progress: number; details?: string }];
  'permission-request': [PermissionRequestData];
  'complete': [ExecutionResult];
  'error': [Error];
}

export interface PermissionRequestData {
  requestId: string;
  taskId: string;
  type: 'tool' | 'question' | 'custom';
  toolName?: string;
  description: string;
  options?: string[];
  timeout: number;
}

// ============================================
// FullModeAdapter
// ============================================

export class FullModeAdapter extends EventEmitter<FullModeAdapterEvents> {
  private tenantManager: TenantManager;
  private workspaceManager: WorkspaceManager;
  private securityLayer: SecurityLayerService;
  private ptyProcesses: Map<string, pty.IPty> = new Map();
  private readonly DEFAULT_TIMEOUT = 600000; // 10 minutos para modo FULL
  private readonly MAX_TIMEOUT = 900000; // 15 minutos máximo

  // Handlers de permisos por taskId
  private permissionHandlers: Map<string, (response: any) => void> = new Map();

  constructor(
    tenantManager?: TenantManager,
    workspaceManager?: WorkspaceManager,
    securityLayerService?: SecurityLayerService
  ) {
    super();
    this.tenantManager = tenantManager || new TenantManager();
    this.workspaceManager = workspaceManager || new WorkspaceManager();
    this.securityLayer = securityLayerService || securityLayer;
  }

  /**
   * Ejecuta una tarea en modo FULL
   */
  async execute(
    prompt: string,
    context: ExecutionContext
  ): Promise<ExecutionResult> {
    const startTime = Date.now();
    const messages: ConversationMessage[] = [];
    const toolsUsed: ToolExecution[] = [];

    try {
      // 1. Validar contexto
      if (!context.tenantId || !context.taskId) {
        throw new Error('tenantId y taskId son requeridos');
      }

      // 2. Obtener configuración del tenant
      const config = await this.tenantManager.getConfig(context.tenantId);
      if (!config) {
        throw new Error(`Tenant ${context.tenantId} not configured`);
      }

      // 3. Asegurar workspace
      const workspacePath = context.workspacePath ||
        this.workspaceManager.ensureWorkspace(context.tenantId);

      // 4. Generar configuración de OpenCode
      const openCodeConfigPath = await this.generateFullModeConfig(
        context.tenantId,
        workspacePath,
        config
      );

      // 5. Construir prompt completo con historial
      const fullPrompt = this.buildPrompt(prompt, context, config);

      // 6. Ejecutar OpenCode
      const result = await this.executeOpenCode(
        context.taskId,
        fullPrompt,
        workspacePath,
        openCodeConfigPath,
        config,
        {
          onMessage: (msg) => {
            messages.push(msg);
            this.emit('message', msg);
          },
          onToolStart: (tool, input) => {
            this.emit('tool-start', tool, input);
          },
          onToolComplete: (tool, input, output) => {
            const execution: ToolExecution = {
              toolName: tool,
              input,
              output,
              status: 'completed',
              timestamp: new Date(),
            };
            toolsUsed.push(execution);
            this.emit('tool-complete', tool, input, output);
          },
          onToolError: (tool, input, error) => {
            const execution: ToolExecution = {
              toolName: tool,
              input,
              status: 'failed',
              timestamp: new Date(),
            };
            toolsUsed.push(execution);
            this.emit('tool-error', tool, input, error);
          },
          onProgress: (step, progress, details) => {
            this.emit('progress', { step, progress, details });
          },
          onPermissionRequest: (request) => {
            this.emit('permission-request', request);
          },
        }
      );

      const executionTime = Date.now() - startTime;

      return {
        success: true,
        content: result.content,
        sessionId: result.sessionId,
        tokensUsed: result.tokensUsed,
        executionTime,
        toolsUsed,
        messages,
      };

    } catch (error) {
      const executionTime = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';

      this.emit('error', error instanceof Error ? error : new Error(errorMessage));

      return {
        success: false,
        content: '',
        executionTime,
        toolsUsed,
        messages,
        error: errorMessage,
      };
    }
  }

  /**
   * Ejecuta OpenCode CLI en modo FULL
   */
  private async executeOpenCode(
    taskId: string,
    prompt: string,
    workspacePath: string,
    configPath: string,
    config: TenantConfig,
    handlers: {
      onMessage: (msg: ConversationMessage) => void;
      onToolStart: (tool: string, input: any) => void;
      onToolComplete: (tool: string, input: any, output: any) => void;
      onToolError: (tool: string, input: any, error: Error) => void;
      onProgress: (step: string, progress: number, details?: string) => void;
      onPermissionRequest: (request: PermissionRequestData) => void;
    }
  ): Promise<{ content: string; sessionId?: string; tokensUsed?: number }> {
    return new Promise((resolve, reject) => {
      let output = '';
      let sessionId: string | undefined;
      let tokensUsed = 0;
      let isResolved = false;

      const timeout = Math.min(this.DEFAULT_TIMEOUT, this.MAX_TIMEOUT);
      const isWindows = process.platform === 'win32';

      // Construir argumentos para modo FULL
      const args = [
        'run',
        '--format', 'json',
        '--model', `${config.provider}/${config.model}`,
        '--agent', 'agento-agent',
        '--max-iterations', '50', // Más iteraciones en modo FULL
        '--timeout', `${timeout}ms`,
        prompt
      ];

      // Variables de entorno
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        OPENCODE_CONFIG: configPath,
        TASK_ID: taskId,
        EXECUTION_MODE: 'FULL',
        // Permitir todas las herramientas en modo FULL
        ALLOWED_TOOLS: FULL_MODE_ALLOWED_TOOLS.join(','),
      };

      console.log(`[FullModeAdapter] Executing OpenCode for task ${taskId}`);
      console.log(`[FullModeAdapter] Mode: FULL`);
      console.log(`[FullModeAdapter] Workspace: ${workspacePath}`);

      // Configurar shell según SO
      const shell = isWindows ? 'powershell.exe' : '/bin/bash';
      const shellArgs = isWindows ? ['-NoProfile', '-Command'] : ['-c'];
      const command = `npx opencode ${args.map(a => this.escapeArg(a, isWindows)).join(' ')}`;

      // Spawn PTY
      const ptyProcess = pty.spawn(shell, [...shellArgs, command], {
        name: 'xterm-256color',
        cols: 120,
        rows: 30,
        cwd: workspacePath,
        env: env as { [key: string]: string }
      });

      this.ptyProcesses.set(taskId, ptyProcess);

      // Timeout handler
      const timeoutHandle = setTimeout(() => {
        if (!isResolved) {
          isResolved = true;
          this.cleanup(taskId);
          reject(new Error(`Timeout after ${timeout}ms`));
        }
      }, timeout);

      // Capturar salida
      ptyProcess.onData((data: string) => {
        output += data;
        this.parseOutput(data, taskId, {
          onSessionId: (id) => { sessionId = id; },
          onTokens: (tokens) => { tokensUsed = tokens; },
          onMessage: (msg) => { handlers.onMessage(msg); },
          onToolStart: (tool, input) => {
            // Validar tool con SecurityLayer (modo FULL permite todo)
            const validation = this.securityLayer.validateTool(tool, ExecutionMode.FULL);

            if (!validation.allowed) {
              console.log(`[FullModeAdapter] Tool '${tool}' bloqueada: ${validation.reason}`);
              handlers.onToolError(tool, input, new Error(validation.reason));
              return;
            }

            handlers.onToolStart(tool, input);
          },
          onToolComplete: (tool, input, output) => {
            handlers.onToolComplete(tool, input, output);
          },
          onToolError: (tool, input, error) => {
            handlers.onToolError(tool, input, error);
          },
          onProgress: (step, progress, details) => {
            handlers.onProgress(step, progress, details);
          }
        });
      });

      // Capturar finalización
      ptyProcess.onExit(({ exitCode }) => {
        if (isResolved) return;
        isResolved = true;
        clearTimeout(timeoutHandle);
        this.ptyProcesses.delete(taskId);

        const content = this.extractResponse(output);

        if (exitCode === 0) {
          resolve({ content, sessionId, tokensUsed });
        } else {
          resolve({
            content: content || this.extractFallbackResponse(output),
            sessionId,
            tokensUsed
          });
        }
      });
    });
  }

  /**
   * Genera configuración de OpenCode para modo FULL
   */
  private async generateFullModeConfig(
    tenantId: string,
    workspacePath: string,
    config: TenantConfig
  ): Promise<string> {
    const openCodeConfig = {
      // Configuración del modelo
      model: `${config.provider}/${config.model}`,
      apiKey: process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY,
      apiUrl: process.env.API_URL,

      // Configuración del agente
      agent: {
        name: 'agento-agent',
        description: 'Agente de IA multi-propósito para AgenTo SaaS',
        instructions: config.knowledgeBase?.instructions || 'Eres un asistente de IA útil y capaz.',
      },

      // Configuración de herramientas - MODO FULL
      tools: {
        // Herramientas de sistema de archivos
        bash: { enabled: true, timeout: 30000 },
        write: { enabled: true },
        edit: { enabled: true },
        read: { enabled: true },
        glob: { enabled: true },
        grep: { enabled: true },
        list: { enabled: true },

        // Herramientas web
        webfetch: { enabled: true, timeout: 30000 },
        websearch: { enabled: true, timeout: 30000 },

        // Herramientas de código
        execute_code: {
          enabled: true,
          languages: ['python', 'javascript', 'typescript'],
          timeout: 60000,
        },

        // Herramientas de Excel/Sheets
        excel_read: { enabled: true },
        excel_write: { enabled: true },
        sheets_read: { enabled: true },
        sheets_write: { enabled: true },

        // Herramientas de conocimiento
        knowledge_query: { enabled: true },
      },

      // Configuración de seguridad
      security: {
        maxIterations: 50,
        maxTokens: 100000,
        timeout: 600000,
        allowedPaths: [workspacePath],
      },

      // Configuración de salida
      output: {
        format: 'json',
        streaming: true,
      },
    };

    // Guardar configuración en archivo temporal
    const configDir = path.join(workspacePath, '.opencode');
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
    }

    const configPath = path.join(configDir, `full-mode-${Date.now()}.json`);
    fs.writeFileSync(configPath, JSON.stringify(openCodeConfig, null, 2));

    return configPath;
  }

  /**
   * Construye el prompt completo
   */
  private buildPrompt(
    prompt: string,
    context: ExecutionContext,
    config: TenantConfig
  ): string {
    const parts: string[] = [];

    // Instrucciones del sistema
    parts.push('=== MODO FULL DE ACCOMPLISH ===');
    parts.push('Tienes acceso completo a todas las herramientas disponibles.');
    parts.push('Puedes ejecutar bash, editar archivos, buscar código, y más.');
    parts.push('');

    // Historial de conversación
    if (context.conversationHistory && context.conversationHistory.length > 0) {
      parts.push('=== HISTORIAL DE CONVERSACIÓN ===');
      context.conversationHistory.slice(-50).forEach(msg => {
        const roleLabel = {
          user: 'Usuario',
          assistant: 'Asistente',
          system: 'Sistema',
          tool: 'Herramienta',
        }[msg.role];

        parts.push(`${roleLabel}: ${msg.content}`);
      });
      parts.push('');
    }

    // Prompt actual
    parts.push('=== TAREA ===');
    parts.push(prompt);

    return parts.join('\n');
  }

  /**
   * Parsea la salida de OpenCode
   */
  private parseOutput(
    data: string,
    taskId: string,
    handlers: {
      onSessionId: (id: string) => void;
      onTokens: (tokens: number) => void;
      onMessage: (msg: ConversationMessage) => void;
      onToolStart: (tool: string, input: any) => void;
      onToolComplete: (tool: string, input: any, output: any) => void;
      onToolError: (tool: string, input: any, error: Error) => void;
      onProgress: (step: string, progress: number, details?: string) => void;
    }
  ): void {
    const lines = data.split('\n');

    for (const line of lines) {
      if (!line.trim() || !line.startsWith('{')) continue;

      try {
        const parsed = JSON.parse(line);

        // Session ID
        if (parsed.sessionID) {
          handlers.onSessionId(parsed.sessionID);
        }

        // Mensajes
        if (parsed.type === 'text' && parsed.part?.text) {
          handlers.onMessage({
            role: 'assistant',
            content: parsed.part.text,
            timestamp: new Date().toISOString(),
          });
        }

        // Progreso
        if (parsed.type === 'step_start') {
          handlers.onProgress('connecting', 0, 'Conectando con el agente...');
        }

        if (parsed.type === 'step_progress') {
          const progress = parsed.part?.progress || 0;
          handlers.onProgress('working', progress, parsed.part?.message);
        }

        // Herramientas
        if (parsed.type === 'tool_use') {
          const toolName = parsed.part?.tool;
          const toolInput = parsed.part?.input;

          if (toolName) {
            handlers.onToolStart(toolName, toolInput);
          }
        }

        if (parsed.type === 'tool_result') {
          const toolName = parsed.part?.tool;
          const toolOutput = parsed.part?.output;

          if (toolName) {
            if (parsed.part?.error) {
              handlers.onToolError(toolName, parsed.part.input, new Error(parsed.part.error));
            } else {
              handlers.onToolComplete(toolName, parsed.part.input, toolOutput);
            }
          }
        }

        // Tokens
        if (parsed.type === 'step_finish') {
          if (parsed.part?.tokens) {
            const totalTokens = (parsed.part.tokens.input || 0) + (parsed.part.tokens.output || 0);
            handlers.onTokens(totalTokens);
          }
          handlers.onProgress('complete', 100, 'Tarea completada');
        }

      } catch (e) {
        // Ignorar errores de parseo
      }
    }
  }

  /**
   * Extrae la respuesta de la salida
   */
  private extractResponse(output: string): string {
    // Remover códigos ANSI
    let cleaned = output.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');
    cleaned = cleaned.replace(/\x1b\[[0-9;]*m/g, '');

    // Buscar líneas JSON con texto
    const lines = cleaned.split('\n');
    const textParts: string[] = [];

    for (const line of lines) {
      if (line.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(line);
          if (parsed.type === 'text' && parsed.part?.text) {
            textParts.push(parsed.part.text);
          }
        } catch (e) {
          // Ignore
        }
      }
    }

    if (textParts.length > 0) {
      return textParts.join('\n');
    }

    // Fallback: buscar texto después de marcadores
    const textMatch = cleaned.match(/(?:Response|Answer|Output|Final):\s*([\s\S]*?)(?=(?:===|$))/i);
    if (textMatch && textMatch[1]) {
      return textMatch[1].trim();
    }

    return cleaned.trim();
  }

  /**
   * Extrae respuesta de fallback
   */
  private extractFallbackResponse(output: string): string {
    let cleaned = output
      .replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '')
      .replace(/\x1b\[[0-9;]*m/g, '')
      .replace(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/g, '')
      .trim();

    if (cleaned.length > 1000) {
      cleaned = cleaned.substring(0, 1000) + '...';
    }

    return cleaned;
  }

  /**
   * Escapa argumentos para shell
   */
  private escapeArg(arg: string, isWindows: boolean): string {
    if (isWindows) {
      if (arg.includes(' ') || arg.includes('"') || arg.includes("'")) {
        return `"${arg.replace(/"/g, '""')}"`;
      }
      return arg;
    } else {
      if (arg.includes(' ') || arg.includes('"') || arg.includes("'") || arg.includes('$')) {
        return `'${arg.replace(/'/g, "'\\''")}'`;
      }
      return arg;
    }
  }

  /**
   * Limpia procesos PTY
   */
  private cleanup(taskId: string): void {
    const process = this.ptyProcesses.get(taskId);
    if (process) {
      try {
        process.kill();
      } catch (e) {
        // Ignore
      }
      this.ptyProcesses.delete(taskId);
    }
  }

  /**
   * Cancela la ejecución actual
   */
  cancel(taskId: string): void {
    this.cleanup(taskId);
  }

  /**
   * Responde a una solicitud de permiso
   */
  respondToPermission(taskId: string, response: any): void {
    const handler = this.permissionHandlers.get(taskId);
    if (handler) {
      handler(response);
      this.permissionHandlers.delete(taskId);
    }
  }

  /**
   * Verifica disponibilidad de OpenCode
   */
  async checkAvailability(): Promise<{ available: boolean; version?: string; error?: string }> {
    try {
      const { execSync } = require('child_process');
      const output = execSync('npx opencode --version', {
        encoding: 'utf-8',
        timeout: 30000
      });
      const versionMatch = output.match(/(\d+\.\d+\.\d+)/);
      return {
        available: true,
        version: versionMatch ? versionMatch[1] : 'unknown'
      };
    } catch (error) {
      return {
        available: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }
}

export const fullModeAdapter = new FullModeAdapter();
