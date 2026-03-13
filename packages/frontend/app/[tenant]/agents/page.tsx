'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Plus, Bot, Loader2, Power, PowerOff, Trash2, Settings } from 'lucide-react';
import { api } from '@/lib/api';
import { storage } from '@/lib/storage';

interface Agent {
  id: string;
  phoneNumberId: string;
  agentMode: string;
  agentInstructions?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export default function AgentsPage() {
  const params = useParams();
  const router = useRouter();
  const tenantSlug = params?.tenant as string;

  const [isLoading, setIsLoading] = useState(true);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchAgents() {
      setIsLoading(true);
      setError(null);

      try {
        const token = storage.getItem<string>('token');
        if (!token) {
          router.push('/login');
          return;
        }

        const data = await api.get<Agent[]>('/whatsapp/agents', token);
        setAgents(data || []);

      } catch (err: any) {
        console.error('Error fetching agents:', err);
        setError(err.message || 'Failed to load agents');
      } finally {
        setIsLoading(false);
      }
    }

    if (tenantSlug) {
      fetchAgents();
    }
  }, [tenantSlug, router]);

  const toggleAgentStatus = async (agentId: string, currentStatus: boolean) => {
    try {
      const token = storage.getItem<string>('token');
      if (!token) return;

      await api.patch(`/whatsapp/agents/${agentId}/toggle`, {}, token);

      // Update local state
      setAgents(agents.map(a =>
        a.id === agentId ? { ...a, isActive: !currentStatus } : a
      ));

    } catch (err: any) {
      console.error('Error toggling agent:', err);
      alert('Error al cambiar estado del agente');
    }
  };

  const deleteAgent = async (agentId: string) => {
    if (!confirm('¿Estás seguro de eliminar este agente?')) return;

    try {
      const token = storage.getItem<string>('token');
      if (!token) return;

      await api.delete(`/whatsapp/agents/${agentId}`, token);
      setAgents(agents.filter(a => a.id !== agentId));

    } catch (err: any) {
      console.error('Error deleting agent:', err);
      alert('Error al eliminar agente');
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Agentes WhatsApp</h1>
          <p className="text-muted-foreground">
            Gestiona tus agentes de atención automatizada
          </p>
        </div>
        <Button asChild>
          <a href={`/${tenantSlug}/agents/new`}>
            <Plus className="mr-2 h-4 w-4" />
            Nuevo Agente
          </a>
        </Button>
      </div>

      {error && (
        <div className="bg-destructive/10 text-destructive px-4 py-3 rounded-md">
          Error: {error}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Lista de Agentes</CardTitle>
          <CardDescription>
            {agents.length} agente{agents.length !== 1 ? 's' : ''} configurado{agents.length !== 1 ? 's' : ''}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {agents.length === 0 ? (
            <div className="text-center py-12">
              <Bot className="mx-auto h-12 w-12 text-muted-foreground" />
              <h3 className="mt-4 text-lg font-semibold">No hay agentes</h3>
              <p className="mt-2 text-muted-foreground">
                Crea tu primer agente para comenzar a automatizar atención por WhatsApp
              </p>
              <Button className="mt-4" asChild>
                <a href={`/${tenantSlug}/agents/new`}>
                  <Plus className="mr-2 h-4 w-4" />
                  Crear Agente
                </a>
              </Button>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ID</TableHead>
                  <TableHead>Phone Number ID</TableHead>
                  <TableHead>Modo</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Creado</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {agents.map((agent) => (
                  <TableRow key={agent.id}>
                    <TableCell className="font-mono text-sm">
                      {agent.id.slice(0, 8)}...
                    </TableCell>
                    <TableCell>{agent.phoneNumberId}</TableCell>
                    <TableCell>
                      <Badge variant={agent.agentMode === 'FULL' ? 'default' : 'secondary'}>
                        {agent.agentMode}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={agent.isActive ? 'success' : 'outline'}>
                        {agent.isActive ? 'Activo' : 'Inactivo'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {new Date(agent.createdAt).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => toggleAgentStatus(agent.id, agent.isActive)}
                          title={agent.isActive ? 'Desactivar' : 'Activar'}
                        >
                          {agent.isActive ? (
                            <PowerOff className="h-4 w-4" />
                          ) : (
                            <Power className="h-4 w-4" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          asChild
                        >
                          <a href={`/${tenantSlug}/agents/${agent.id}`}>
                            <Settings className="h-4 w-4" />
                          </a>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => deleteAgent(agent.id)}
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
