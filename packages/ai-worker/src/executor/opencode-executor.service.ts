/**
 * OpenCode Executor - Ejecutor real de OpenCode CLI
 */

import * as pty from 'node-pty';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { EventEmitter } from 'events';
import { CliResolverService } from './cli-resolver';

export interface ExecutionContext {
  tenantId: string;
  mode: 'FULL' | 'LIMITED';
  workspacePath: string;
  provider?: string;
  model?: string;
}

export interface ExecutionInput {
  prompt: string;
  context?: string;
  tools?: string[];
}

export interface ExecutionOutput {
  response: string;
  sessionId?: string;
  tokens?: {
    input: number;
    output: number;
    total: number;
  };
  tools?: {
    name: string;
    input: any;
    output: string;
  }[];
  error?: string;
}

export class OpenCodeExecutor extends EventEmitter {
  private cliResolver: CliResolverService;
  private activeProcesses: Map<string, pty.IPty> = new Map();

  constructor() {
    super();
    this.cliResolver = new CliResolverService();
  }

  async execute(
    context: ExecutionContext,
    input: ExecutionInput,
    options: {
      timeout?: number;
    } = {}
  ): Promise<ExecutionOutput> {
    const sessionId = this.generateSessionId();
    const timeout = options.timeout || 300000;
    const workspacePath = context.workspacePath || this.getDefaultWorkspace(context.tenantId);

    if (!fs.existsSync(workspacePath)) {
      fs.mkdirSync(workspacePath, { recursive: true });
    }

    try {
      const cli = await this.cliResolver.resolve();

      const shell = process.platform === 'win32' ? 'powershell.exe' : '/bin/bash';
      const args = this.buildArgs(context, input);
      
      const command = cli.source === 'npx' 
        ? `npx opencode ${args.join(' ')}`
        : `${cli.cliPath} ${args.join(' ')}`;
      
      const ptyProcess = pty.spawn(shell, ['-c', command], {
        name: 'xterm-256color',
        cols: 120,
        rows: 30,
        cwd: workspacePath,
        env: {
          ...process.env,
          TENANT_ID: context.tenantId,
          EXECUTION_MODE: context.mode,
          OPENCODE_WORKSPACE: workspacePath,
          TERM: 'xterm-256color',
        },
      });

      this.activeProcesses.set(sessionId, ptyProcess);

      return new Promise((resolve, reject) => {
        let output = '';
        let toolCalls: ExecutionOutput['tools'] = [];

        const timeoutHandle = setTimeout(() => {
          ptyProcess.kill();
          reject(new Error('Execution timeout'));
        }, timeout);

        ptyProcess.onData((data: string) => {
          output += data;
          this.emit('message', data);
        });

        ptyProcess.onExit(({ exitCode }) => {
          clearTimeout(timeoutHandle);
          this.activeProcesses.delete(sessionId);

          if (exitCode === 0) {
            const result: ExecutionOutput = {
              response: this.extractResponse(output),
              sessionId,
              tools: toolCalls,
            };
            this.emit('complete', result);
            resolve(result);
          } else {
            const error = new Error(`OpenCode exited with code ${exitCode}`);
            this.emit('error', error);
            reject(error);
          }
        });
      });
    } catch (error) {
      return {
        response: '',
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async cancelExecution(sessionId: string): Promise<void> {
    const process = this.activeProcesses.get(sessionId);
    if (process) {
      process.kill();
      this.activeProcesses.delete(sessionId);
    }
  }

  cancelAll(): void {
    for (const [, process] of this.activeProcesses) {
      process.kill();
    }
    this.activeProcesses.clear();
  }

  private buildArgs(context: ExecutionContext, input: ExecutionInput): string[] {
    const args: string[] = ['--no-interactive'];
    
    args.push('--prompt', `"${input.prompt}"`);

    if (context.provider) {
      args.push('--provider', context.provider);
    }

    if (context.model) {
      args.push('--model', context.model);
    }

    if (context.mode === 'LIMITED') {
      args.push('--limited');
    }

    if (input.tools && input.tools.length > 0) {
      args.push('--tools', input.tools.join(','));
    }

    return args;
  }

  private extractResponse(output: string): string {
    const lines = output.split('\n');
    const responseLines: string[] = [];
    let inResponse = false;

    for (const line of lines) {
      if (line.includes('=== Response ===') || line.includes('Output:')) {
        inResponse = true;
        continue;
      }
      if (line.includes('=== End ===')) {
        break;
      }
      if (inResponse && line.trim()) {
        responseLines.push(line);
      }
    }

    return responseLines.join('\n').trim() || output;
  }

  private getDefaultWorkspace(tenantId: string): string {
    return path.join(os.homedir(), '.agento', 'workspaces', tenantId);
  }

  private generateSessionId(): string {
    return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}

export const openCodeExecutor = new OpenCodeExecutor();
