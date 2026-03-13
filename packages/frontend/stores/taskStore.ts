/**
 * Task Store - Estado global para accomplish usando Zustand
 *
 * Maneja el estado de tareas, mensajes, permisos y loading
 */

import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import {
  AccomplishClient,
  Task,
  TaskMessage,
  PermissionRequest,
  CreateTaskRequest,
  FollowUpRequest,
} from '@/lib/accomplish-client';
import { useStreamingStore, ConnectionState } from './streamingStore';

// ============================================
// Store State
// ============================================

interface AccomplishState {
  // Estado actual
  currentTask: Task | null;
  messages: TaskMessage[];
  isLoading: boolean;
  isProcessing: boolean;
  permissionRequest: PermissionRequest | null;

  // Errores
  error: string | null;

  // SSE connection
  isConnected: boolean;
  unsubscribe: (() => void) | null;

  // Cliente
  client: AccomplishClient | null;
}

// ============================================
// Store Actions
// ============================================

interface AccomplishActions {
  // Inicialización
  initClient: (tenant: string, getAuthHeaders: () => Record<string, string>) => void;

  // Gestión de tareas
  createTask: (request: CreateTaskRequest) => Promise<void>;
  getTask: (taskId: string) => Promise<Task>;
  followUp: (message: string) => Promise<void>;
  cancelTask: () => Promise<void>;

  // Gestión de permisos
  respondToPermission: (decision: 'allow' | 'deny', options?: string[], customResponse?: string) => Promise<void>;

  // Gestión de estado
  clearCurrentTask: () => void;
  clearError: () => void;
  clearPermissionRequest: () => void;

  // Event handlers
  handleTaskEvent: (event: any) => void;
}

// ============================================
// Combined Store
// ============================================

type AccomplishStore = AccomplishState & AccomplishActions;

export const useAccomplishStore = create<AccomplishStore>()(
  devtools(
    persist(
      (set, get) => ({
        // Estado inicial
        currentTask: null,
        messages: [],
        isLoading: false,
        isProcessing: false,
        permissionRequest: null,
        error: null,
        isConnected: false,
        unsubscribe: null,
        client: null,

        // Inicializar cliente
        initClient: (tenant, getAuthHeaders) => {
          const client = new AccomplishClient(tenant, getAuthHeaders);
          set({ client });
        },

        // Crear tarea
        createTask: async (request) => {
          const { client, unsubscribe } = get();

          if (!client) {
            set({ error: 'Cliente no inicializado' });
            return;
          }

          // Limpiar estado anterior
          if (unsubscribe) {
            unsubscribe();
          }

          // Desconectar streaming anterior
          useStreamingStore.getState().disconnect();

          set({
            isLoading: true,
            isProcessing: true,
            error: null,
            messages: [],
            permissionRequest: null,
          });

          try {
            const task = await client.createTask(request);

            set({ currentTask: task, isLoading: false });

            // Suscribirse a eventos SSE usando streamingStore
            const baseUrl = process.env.NEXT_PUBLIC_API_URL || '';
            const headers = client['getAuthHeaders'] ? client['getAuthHeaders']() : {};

            useStreamingStore.getState().connect({
              url: `${baseUrl}/api/v1/${client['tenant']}/accomplish/tasks/${task.id}/events`,
              headers,
              reconnectInterval: 2000,
              maxReconnectAttempts: 10,
              backoffMultiplier: 1.5,
            });

            // Escuchar mensajes del streamingStore
            const unsubscribeStreaming = useStreamingStore.subscribe(
              (state) => state.messageBuffer,
              (messages) => {
                const lastMessage = messages[messages.length - 1];
                if (!lastMessage) return;

                switch (lastMessage.type) {
                  case 'message':
                    set((state) => ({
                      messages: [...state.messages, lastMessage.data],
                    }));
                    break;

                  case 'tool':
                    set((state) => ({
                      messages: [
                        ...state.messages,
                        {
                          id: `tool-${Date.now()}`,
                          role: 'tool',
                          content: `Ejecutando ${lastMessage.data.toolName}...`,
                          timestamp: new Date().toISOString(),
                          metadata: {
                            toolName: lastMessage.data.toolName,
                            input: lastMessage.data.input,
                          },
                        },
                      ],
                    }));
                    break;

                  case 'permission':
                    set({ permissionRequest: lastMessage.data });
                    break;

                  case 'complete':
                    set((state) => ({
                      currentTask: state.currentTask ? {
                        ...state.currentTask,
                        result: lastMessage.data.result,
                      } : null,
                      isProcessing: false,
                    }));
                    break;

                  case 'error':
                    set({
                      error: lastMessage.data.error,
                      isProcessing: false,
                    });
                    break;
                }
              }
            );

            set({ 
              unsubscribe: () => {
                unsubscribeStreaming();
                useStreamingStore.getState().disconnect();
              } 
            });
          } catch (error) {
            set({
              error: error instanceof Error ? error.message : 'Error al crear tarea',
              isLoading: false,
              isProcessing: false,
            });
          }
        },

        // Obtener tarea
        getTask: async (taskId) => {
          const { client } = get();

          if (!client) {
            set({ error: 'Cliente no inicializado' });
            throw new Error('Cliente no inicializado');
          }

          try {
            const task = await client.getTask(taskId);
            set({ currentTask: task, messages: task.messages || [] });
            return task;
          } catch (error) {
            const errorMsg = error instanceof Error ? error.message : 'Error al obtener tarea';
            set({ error: errorMsg });
            throw error;
          }
        },

        // Follow-up
        followUp: async (message) => {
          const { client, currentTask, unsubscribe } = get();

          if (!client || !currentTask) {
            set({ error: 'No hay tarea activa' });
            return;
          }

          // Limpiar suscripción anterior
          if (unsubscribe) {
            unsubscribe();
            set({ unsubscribe: null });
          }

          set({
            isProcessing: true,
            error: null,
          });

          // Agregar mensaje de usuario
          const userMessage: TaskMessage = {
            id: `user-${Date.now()}`,
            role: 'user',
            content: message,
            timestamp: new Date().toISOString(),
          };

          set((state) => ({
            messages: [...state.messages, userMessage],
          }));

          try {
            const updatedTask = await client.sendFollowUp(currentTask.id, { message });

            set({ currentTask: updatedTask });

            // Re-suscribirse a eventos
            const cleanup = client.subscribeToTask(currentTask.id, {
              onConnected: () => {
                set({ isConnected: true });
              },

              onMessage: (msg) => {
                const { messages } = get();
                set({ messages: [...messages, msg] });
              },

              onTool: (toolName, input) => {
                const { messages } = get();
                set({
                  messages: [
                    ...messages,
                    {
                      id: `tool-${Date.now()}`,
                      role: 'tool',
                      content: `Ejecutando ${toolName}...`,
                      timestamp: new Date().toISOString(),
                      metadata: { toolName, input },
                    },
                  ],
                });
              },

              onPermission: (request) => {
                set({ permissionRequest: request });
              },

              onProgress: (step, progress, details) => {
                console.log(`Progress: ${step} - ${progress}%`, details);
              },

              onComplete: (result) => {
                const { currentTask } = get();
                if (currentTask) {
                  set({
                    currentTask: { ...currentTask, result },
                    isProcessing: false,
                    isConnected: false,
                  });
                }
              },

              onError: (error) => {
                set({
                  error,
                  isProcessing: false,
                  isConnected: false,
                });
              },
            });

            set({ unsubscribe: cleanup });
          } catch (error) {
            set({
              error: error instanceof Error ? error.message : 'Error al enviar follow-up',
              isProcessing: false,
            });
          }
        },

        // Cancelar tarea
        cancelTask: async () => {
          const { client, currentTask, unsubscribe } = get();

          if (!client || !currentTask) {
            set({ error: 'No hay tarea activa' });
            return;
          }

          try {
            await client.cancelTask(currentTask.id);

            // Limpiar suscripción
            if (unsubscribe) {
              unsubscribe();
            }

            set({
              currentTask: { ...currentTask, status: 'CANCELLED' },
              isProcessing: false,
              isConnected: false,
              unsubscribe: null,
            });
          } catch (error) {
            set({
              error: error instanceof Error ? error.message : 'Error al cancelar tarea',
            });
          }
        },

        // Responder a permiso
        respondToPermission: async (decision, options, customResponse) => {
          const { client, permissionRequest } = get();

          if (!client || !permissionRequest) {
            return;
          }

          try {
            await client.respondToPermission(permissionRequest.id, {
              decision,
              options,
              customResponse,
            });

            set({ permissionRequest: null });
          } catch (error) {
            set({
              error: error instanceof Error ? error.message : 'Error al responder permiso',
            });
          }
        },

        // Limpiar tarea actual
        clearCurrentTask: () => {
          const { unsubscribe } = get();
          if (unsubscribe) {
            unsubscribe();
          }

          set({
            currentTask: null,
            messages: [],
            isLoading: false,
            isProcessing: false,
            permissionRequest: null,
            error: null,
            isConnected: false,
            unsubscribe: null,
          });
        },

        // Limpiar error
        clearError: () => {
          set({ error: null });
        },

        // Limpiar solicitud de permiso
        clearPermissionRequest: () => {
          set({ permissionRequest: null });
        },

        // Manejar evento de tarea
        handleTaskEvent: (event) => {
          console.log('Task event:', event);
          // Este método puede usarse para manejar eventos externos
        },
      }),
      {
        name: 'accomplish-storage',
        partialize: (state) => ({
          // Solo persistir ciertos campos
          currentTask: state.currentTask,
          messages: state.messages,
        }),
      }
    )
  )
);
