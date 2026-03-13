'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { storage } from '@/lib/storage';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import {
  Bot,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Plus,
  Edit,
  Trash2,
  Check,
  X,
} from 'lucide-react';
import Link from 'next/link';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';

interface AIModel {
  id: string;
  modelId: string;
  displayName: string;
  description?: string;
  isActive: boolean;
  maxTokens?: number;
  supportsVision: boolean;
  supportsTools: boolean;
  supportsStreaming: boolean;
  costPer1kTokens?: number;
}

interface AIProvider {
  id: string;
  provider: string;
  displayName: string;
  description?: string;
  isActive: boolean;
  isDefault: boolean;
  apiKeyName: string;
  models: AIModel[];
}

interface ProvidersResponse {
  providers: AIProvider[];
}

export default function AdminAIModelsPage() {
  const [data, setData] = useState<ProvidersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [providerDialog, setProviderDialog] = useState(false);
  const [modelDialog, setModelDialog] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<AIProvider | null>(null);
  const [selectedModel, setSelectedModel] = useState<AIModel | null>(null);
  const [editProvider, setEditProvider] = useState<Partial<AIProvider>>({});
  const [editModel, setEditModel] = useState<Partial<AIModel>>({});

  useEffect(() => {
    loadProviders();
  }, []);

  const loadProviders = async () => {
    setLoading(true);
    try {
      const token = storage.getItem<string>('token');
      if (!token) return;

      const result = await api.get<ProvidersResponse>('/admin/ai-providers', token);
      setData(result);
    } catch (err) {
      console.error('Error loading AI providers:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveProvider = async () => {
    setSaving(true);
    try {
      const token = storage.getItem<string>('token');
      if (!token) return;

      const isEdit = !!editProvider.id;
      const endpoint = isEdit
        ? `/admin/ai-providers/${editProvider.id}`
        : '/admin/ai-providers';

      await (isEdit ? api.put : api.post)(
        endpoint,
        editProvider,
        token
      );

      setProviderDialog(false);
      setEditProvider({});
      loadProviders();
    } catch (err) {
      console.error('Error saving provider:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveModel = async () => {
    setSaving(true);
    try {
      const token = storage.getItem<string>('token');
      if (!token) return;

      const isEdit = !!editModel.id;
      const endpoint = isEdit
        ? `/admin/ai-models/${editModel.id}`
        : '/admin/ai-models';

      await (isEdit ? api.put : api.post)(
        endpoint,
        {
          ...editModel,
          providerId: selectedProvider?.id,
        },
        token
      );

      setModelDialog(false);
      setEditModel({});
      setSelectedModel(null);
      loadProviders();
    } catch (err) {
      console.error('Error saving model:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteModel = async () => {
    setSaving(true);
    try {
      const token = storage.getItem<string>('token');
      if (!token || !selectedModel?.id) return;

      await api.delete(`/admin/ai-models/${selectedModel.id}`, token);

      setDeleteDialog(false);
      setSelectedModel(null);
      loadProviders();
    } catch (err) {
      console.error('Error deleting model:', err);
    } finally {
      setSaving(false);
    }
  };

  const openProviderDialog = (provider?: AIProvider) => {
    if (provider) {
      setEditProvider(provider);
    } else {
      setEditProvider({
        provider: '',
        displayName: '',
        apiKeyName: '',
        isActive: true,
      });
    }
    setProviderDialog(true);
  };

  const openModelDialog = (provider: AIProvider, model?: AIModel) => {
    setSelectedProvider(provider);
    if (model) {
      setEditModel(model);
    } else {
      setEditModel({
        modelId: '',
        displayName: '',
        isActive: true,
        supportsTools: true,
        supportsStreaming: true,
      });
    }
    setModelDialog(true);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Modelos de IA</h1>
          <p className="text-muted-foreground">
            Configura los proveedores de IA y sus modelos disponibles
          </p>
        </div>
        <Link href="/admin">
          <Button variant="outline" size="sm">
            <ChevronLeft className="mr-2 h-4 w-4" />
            Volver
          </Button>
        </Link>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Proveedores y Modelos ({data?.providers.length || 0})</CardTitle>
            <Button onClick={() => openProviderDialog()} size="sm">
              <Plus className="mr-2 h-4 w-4" />
              Nuevo Proveedor
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {data?.providers.map((provider) => (
            <div key={provider.id} className="mb-6 last:mb-0">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Bot className="h-5 w-5" />
                  <h3 className="font-semibold">{provider.displayName}</h3>
                  <Badge variant={provider.isActive ? 'default' : 'secondary'}>
                    {provider.provider}
                  </Badge>
                  {provider.isDefault && (
                    <Badge variant="outline">Por defecto</Badge>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => openProviderDialog(provider)}
                  >
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => this.openModelDialog(provider)}
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    Modelo
                  </Button>
                </div>
              </div>
              <p className="text-sm text-muted-foreground mb-3">
                {provider.description || 'Sin descripción'}
              </p>

              {provider.models.length > 0 && (
                <div className="ml-6 border-l-2 border-muted pl-4">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Modelo</TableHead>
                        <TableHead>ID</TableHead>
                        <TableHead>Tokens Max</TableHead>
                        <TableHead>Características</TableHead>
                        <TableHead>Estado</TableHead>
                        <TableHead>Acciones</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {provider.models.map((model) => (
                        <TableRow key={model.id}>
                          <TableCell className="font-medium">
                            {model.displayName}
                          </TableCell>
                          <TableCell className="text-xs font-mono">
                            {model.modelId}
                          </TableCell>
                          <TableCell>
                            {model.maxTokens ? model.maxTokens.toLocaleString() : '-'}
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {model.supportsVision && (
                                <Badge variant="outline" className="text-xs">
                                  Vision
                                </Badge>
                              )}
                              {model.supportsTools && (
                                <Badge variant="outline" className="text-xs">
                                  Tools
                                </Badge>
                              )}
                              {model.supportsStreaming && (
                                <Badge variant="outline" className="text-xs">
                                  Streaming
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            {model.isActive ? (
                              <Check className="h-4 w-4 text-green-500" />
                            ) : (
                              <X className="h-4 w-4 text-gray-400" />
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="flex gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => this.openModelDialog(provider, model)}
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setSelectedModel(model);
                                  setDeleteDialog(true);
                                }}
                              >
                                <Trash2 className="h-4 w-4 text-red-500" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Provider Dialog */}
      <Dialog open={providerDialog} onOpenChange={setProviderDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editProvider.id ? 'Editar' : 'Nuevo'} Proveedor
            </DialogTitle>
            <DialogDescription>
              Configura un proveedor de IA (Anthropic, OpenAI, Google, etc.)
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Nombre del proveedor</Label>
              <Input
                value={editProvider.provider || ''}
                onChange={(e) =>
                  setEditProvider({ ...editProvider, provider: e.target.value })
                }
                placeholder="anthropic"
              />
            </div>
            <div>
              <Label>Nombre para mostrar</Label>
              <Input
                value={editProvider.displayName || ''}
                onChange={(e) =>
                  setEditProvider({
                    ...editProvider,
                    displayName: e.target.value,
                  })
                }
                placeholder="Anthropic (Claude)"
              />
            </div>
            <div>
              <Label>Nombre de variable de API Key</Label>
              <Input
                value={editProvider.apiKeyName || ''}
                onChange={(e) =>
                  setEditProvider({
                    ...editProvider,
                    apiKeyName: e.target.value,
                  })
                }
                placeholder="ANTHROPIC_API_KEY"
              />
              <p className="text-xs text-muted-foreground mt-1">
                Nombre de la variable de entorno que contiene la API key
              </p>
            </div>
            <div>
              <Label>Descripción</Label>
              <Textarea
                value={editProvider.description || ''}
                onChange={(e) =>
                  setEditProvider({
                    ...editProvider,
                    description: e.target.value,
                  })
                }
                rows={3}
              />
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <Switch
                  checked={editProvider.isActive ?? true}
                  onCheckedChange={(checked) =>
                    setEditProvider({ ...editProvider, isActive: checked })
                  }
                />
                <Label>Activo</Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  checked={editProvider.isDefault ?? false}
                  onCheckedChange={(checked) =>
                    setEditProvider({ ...editProvider, isDefault: checked })
                  }
                />
                <Label>Por defecto</Label>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setProviderDialog(false)}
            >
              Cancelar
            </Button>
            <Button onClick={handleSaveProvider} disabled={saving}>
              {saving ? 'Guardando...' : 'Guardar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Model Dialog */}
      <Dialog open={modelDialog} onOpenChange={setModelDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editModel?.id ? 'Editar' : 'Nuevo'} Modelo
            </DialogTitle>
            <DialogDescription>
              Configura un modelo de IA para el proveedor{' '}
              {selectedProvider?.displayName}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>ID del modelo</Label>
              <Input
                value={editModel?.modelId || ''}
                onChange={(e) =>
                  setEditModel({ ...editModel!, modelId: e.target.value })
                }
                placeholder="claude-3-5-sonnet-20241022"
              />
            </div>
            <div>
              <Label>Nombre para mostrar</Label>
              <Input
                value={editModel?.displayName || ''}
                onChange={(e) =>
                  setEditModel({ ...editModel!, displayName: e.target.value })
                }
                placeholder="Claude 3.5 Sonnet"
              />
            </div>
            <div>
              <Label>Descripción</Label>
              <Textarea
                value={editModel?.description || ''}
                onChange={(e) =>
                  setEditModel({ ...editModel!, description: e.target.value })
                }
                rows={2}
              />
            </div>
            <div>
              <Label>Tokens máximos</Label>
              <Input
                type="number"
                value={editModel?.maxTokens || ''}
                onChange={(e) =>
                  setEditModel({
                    ...editModel!,
                    maxTokens: parseInt(e.target.value) || undefined,
                  })
                }
                placeholder="200000"
              />
            </div>
            <div>
              <Label>Costo por 1000 tokens (USD)</Label>
              <Input
                type="number"
                step="0.001"
                value={editModel?.costPer1kTokens || ''}
                onChange={(e) =>
                  setEditModel({
                    ...editModel!,
                    costPer1kTokens: parseFloat(e.target.value) || undefined,
                  })
                }
                placeholder="0.003"
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Switch
                  checked={editModel?.isActive ?? true}
                  onCheckedChange={(checked) =>
                    setEditModel({ ...editModel!, isActive: checked })
                  }
                />
                <Label>Activo</Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  checked={editModel?.supportsVision ?? false}
                  onCheckedChange={(checked) =>
                    setEditModel({ ...editModel!, supportsVision: checked })
                  }
                />
                <Label>Soporta visión</Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  checked={editModel?.supportsTools ?? true}
                  onCheckedChange={(checked) =>
                    setEditModel({ ...editModel!, supportsTools: checked })
                  }
                />
                <Label>Soporta herramientas</Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  checked={editModel?.supportsStreaming ?? true}
                  onCheckedChange={(checked) =>
                    setEditModel({ ...editModel!, supportsStreaming: checked })
                  }
                />
                <Label>Soporta streaming</Label>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModelDialog(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSaveModel} disabled={saving}>
              {saving ? 'Guardando...' : 'Guardar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteDialog} onOpenChange={setDeleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Eliminar Modelo</DialogTitle>
            <DialogDescription>
              ¿Estás seguro de que quieres eliminar el modelo{' '}
              <strong>{selectedModel?.displayName}</strong>? Esta acción no se
              puede deshacer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteDialog(false)}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteModel}
              disabled={saving}
            >
              {saving ? 'Eliminando...' : 'Eliminar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
