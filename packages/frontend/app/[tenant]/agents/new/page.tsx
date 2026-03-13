'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ArrowLeft,
  Bot,
  Building2,
  Clock,
  HelpCircle,
  Save,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import { api } from '@/lib/api';
import { storage } from '@/lib/storage';

interface FaqItem {
  question: string;
  answer: string;
  keywords: string[];
}

interface BusinessHours {
  [key: string]: { open: string; close: string; closed?: boolean };
}

interface AgentConfig {
  // WhatsApp Config
  phoneNumberId: string;
  phoneNumber: string;
  accessToken: string;
  webhookVerifyToken: string;

  // Connection Type
  connectionType: 'CLOUD_API' | 'BAILEYS';

  // Agent Identity
  agentName: string;
  agentRole: string;
  agentStyle: string;
  agentLanguage: string;

  // Business Info
  businessName: string;
  businessType: string;
  businessDescription: string;
  businessHours: BusinessHours;
  businessPolicies: Array<{ title: string; description: string }>;

  // Knowledge
  agentInstructions: string;
  faq: FaqItem[];

  // Mode
  agentMode: 'FULL' | 'LIMITED';
  isDraft: boolean;

  // Tools Configuration (PLAN #4)
  allowedTools: string[];
  blockedTools: string[];
}

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const DAY_LABELS: Record<string, string> = {
  monday: 'Lunes',
  tuesday: 'Martes',
  wednesday: 'Miércoles',
  thursday: 'Jueves',
  friday: 'Viernes',
  saturday: 'Sábado',
  sunday: 'Domingo',
};

const AGENT_ROLES = [
  { value: 'ventas', label: 'Ventas' },
  { value: 'soporte', label: 'Soporte Técnico' },
  { value: 'atencion', label: 'Atención al Cliente' },
  { value: 'proveedores', label: 'Atención a Proveedores' },
  { value: 'operaciones', label: 'Operaciones Internas' },
];

const AGENT_STYLES = [
  { value: 'formal', label: 'Formal' },
  { value: 'casual', label: 'Casual' },
  { value: 'amigable', label: 'Amigable' },
  { value: 'profesional', label: 'Profesional' },
];

const BUSINESS_TYPES = [
  { value: 'retail', label: 'Retail / Comercio' },
  { value: 'servicios', label: 'Servicios' },
  { value: 'tecnologia', label: 'Tecnología' },
  { value: 'restaurantes', label: 'Restaurantes / Gastronomía' },
  { value: 'salud', label: 'Salud / Bienestar' },
  { value: 'educacion', label: 'Educación' },
  { value: 'inmobiliaria', label: 'Inmobiliaria' },
  { value: 'otro', label: 'Otro' },
];

// PLAN #4: Herramientas disponibles por modo
const LIMITED_MODE_TOOLS = [
  { value: 'read', label: 'Leer Archivos', description: 'Leer contenido de archivos' },
  { value: 'glob', label: 'Buscar Archivos', description: 'Buscar archivos por patrón' },
  { value: 'grep', label: 'Buscar en Archivos', description: 'Buscar texto dentro de archivos' },
  { value: 'excel_read', label: 'Leer Excel', description: 'Leer archivos Excel' },
  { value: 'sheets_read', label: 'Leer Google Sheets', description: 'Leer hojas de cálculo de Google' },
  { value: 'knowledge_query', label: 'Consultar Base de Conocimiento', description: 'Buscar en la base de conocimiento' },
];

const FULL_MODE_TOOLS = [
  ...LIMITED_MODE_TOOLS,
  { value: 'bash', label: 'Ejecutar Comandos', description: 'Ejecutar comandos de terminal' },
  { value: 'write', label: 'Escribir Archivos', description: 'Crear y modificar archivos' },
  { value: 'edit', label: 'Editar Archivos', description: 'Editar líneas específicas de archivos' },
  { value: 'excel_write', label: 'Escribir Excel', description: 'Crear y modificar archivos Excel' },
  { value: 'sheets_write', label: 'Escribir Google Sheets', description: 'Modificar hojas de cálculo de Google' },
  { value: 'sheets_append', label: 'Agregar a Google Sheets', description: 'Agregar filas a hojas de cálculo' },
  { value: 'task', label: 'Crear Subtareas', description: 'Crear subtareas agenticas' },
];

const DANGEROUS_TOOLS = ['bash', 'write', 'edit', 'task'];

// Función auxiliar para obtener las herramientas según el modo
const getToolsForMode = (mode: 'FULL' | 'LIMITED') => {
  return mode === 'FULL' ? FULL_MODE_TOOLS : LIMITED_MODE_TOOLS;
};

export default function NewAgentPage() {
  const params = useParams();
  const router = useRouter();
  const tenantSlug = params?.tenant as string;

  const [isLoading, setIsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('whatsapp');
  
  // Baileys state
  const [baileysStatus, setBaileysStatus] = useState<string>('DISCONNECTED');
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  const [config, setConfig] = useState<AgentConfig>({
    phoneNumberId: '',
    phoneNumber: '',
    accessToken: '',
    webhookVerifyToken: '',
    connectionType: 'CLOUD_API',
    agentName: '',
    agentRole: '',
    agentStyle: 'profesional',
    agentLanguage: 'es',
    businessName: '',
    businessType: '',
    businessDescription: '',
    businessHours: {
      monday: { open: '09:00', close: '18:00' },
      tuesday: { open: '09:00', close: '18:00' },
      wednesday: { open: '09:00', close: '18:00' },
      thursday: { open: '09:00', close: '18:00' },
      friday: { open: '09:00', close: '18:00' },
      saturday: { open: '09:00', close: '13:00', closed: false },
      sunday: { open: '00:00', close: '00:00', closed: true },
    },
    businessPolicies: [],
    agentInstructions: '',
    faq: [],
    agentMode: 'LIMITED',
    isDraft: true,
    allowedTools: [],
    blockedTools: ['bash', 'write', 'edit', 'task'],
  });

  const updateConfig = <K extends keyof AgentConfig>(key: K, value: AgentConfig[K]) => {
    setConfig(prev => ({ ...prev, [key]: value }));
  };

  const updateBusinessHours = (day: string, field: 'open' | 'close' | 'closed', value: string | boolean) => {
    setConfig(prev => ({
      ...prev,
      businessHours: {
        ...prev.businessHours,
        [day]: {
          ...prev.businessHours[day],
          [field]: value,
        },
      },
    }));
  };

  const addFaq = () => {
    setConfig(prev => ({
      ...prev,
      faq: [...prev.faq, { question: '', answer: '', keywords: [] }],
    }));
  };

  const updateFaq = (index: number, field: keyof FaqItem, value: string | string[]) => {
    setConfig(prev => ({
      ...prev,
      faq: prev.faq.map((item, i) =>
        i === index ? { ...item, [field]: value } : item
      ),
    }));
  };

  const removeFaq = (index: number) => {
    setConfig(prev => ({
      ...prev,
      faq: prev.faq.filter((_, i) => i !== index),
    }));
  };

  const addPolicy = () => {
    setConfig(prev => ({
      ...prev,
      businessPolicies: [...prev.businessPolicies, { title: '', description: '' }],
    }));
  };

  const updatePolicy = (index: number, field: 'title' | 'description', value: string) => {
    setConfig(prev => ({
      ...prev,
      businessPolicies: prev.businessPolicies.map((item, i) =>
        i === index ? { ...item, [field]: value } : item
      ),
    }));
  };

  const removePolicy = (index: number) => {
    setConfig(prev => ({
      ...prev,
      businessPolicies: prev.businessPolicies.filter((_, i) => i !== index),
    }));
  };

  // PLAN #4: Manejo de herramientas
  const toggleAllowedTool = (toolValue: string) => {
    setConfig(prev => {
      const isAllowed = prev.allowedTools.includes(toolValue);
      const newAllowed = isAllowed
        ? prev.allowedTools.filter(t => t !== toolValue)
        : [...prev.allowedTools, toolValue];

      // Si se agrega a allowed, quitar de blocked
      const newBlocked = isAllowed
        ? prev.blockedTools
        : prev.blockedTools.filter(t => t !== toolValue);

      return { ...prev, allowedTools: newAllowed, blockedTools: newBlocked };
    });
  };

  const toggleBlockedTool = (toolValue: string) => {
    setConfig(prev => {
      const isBlocked = prev.blockedTools.includes(toolValue);
      const newBlocked = isBlocked
        ? prev.blockedTools.filter(t => t !== toolValue)
        : [...prev.blockedTools, toolValue];

      // Si se agrega a blocked, quitar de allowed
      const newAllowed = isBlocked
        ? prev.allowedTools
        : prev.allowedTools.filter(t => t !== toolValue);

      return { ...prev, allowedTools: newAllowed, blockedTools: newBlocked };
    });
  };

  const resetToolsToDefault = () => {
    const defaultBlocked = config.agentMode === 'FULL' ? [] : DANGEROUS_TOOLS;
    setConfig(prev => ({
      ...prev,
      allowedTools: [],
      blockedTools: defaultBlocked,
    }));
  };

  const handleSave = async () => {
    if (!config.phoneNumberId || !config.accessToken || !config.webhookVerifyToken) {
      alert('Por favor completa los campos obligatorios de WhatsApp');
      setActiveTab('whatsapp');
      return;
    }

    setIsLoading(true);
    try {
      const token = storage.getItem<string>('token');
      if (!token) {
        router.push('/login');
        return;
      }

      // Create WhatsApp config
      await api.post('/whatsapp/agents', {
        phoneNumberId: config.phoneNumberId,
        phoneNumber: config.phoneNumber,
        accessToken: config.accessToken,
        webhookVerifyToken: config.webhookVerifyToken,
        isActive: false,
        isDraft: true,
        agentMode: config.agentMode,
        allowedTools: config.allowedTools,
        blockedTools: config.blockedTools,
      }, token);

      // Update identity
      await api.put('/opencode/agent-identity', {
        agentName: config.agentName,
        agentRole: config.agentRole,
        agentStyle: config.agentStyle,
        agentLanguage: config.agentLanguage,
        businessName: config.businessName,
        businessType: config.businessType,
        businessDescription: config.businessDescription,
        businessHours: config.businessHours,
        businessPolicies: config.businessPolicies,
        agentInstructions: config.agentInstructions,
        faq: config.faq,
        isDraft: true,
      }, token);

      router.push(`/${tenantSlug}/agents`);

    } catch (err: any) {
      console.error('Error creating agent:', err);
      alert('Error al crear el agente: ' + (err.message || 'Error desconocido'));
    } finally {
      setIsLoading(false);
    }
  };

  // Baileys connection functions
  const connectBaileys = async () => {
    const token = storage.getItem<string>('token');
    if (!token) {
      router.push('/login');
      return;
    }

    setIsConnecting(true);
    setQrCode(null);
    
    try {
      const response = await api.post(`/whatsapp/baileys/${tenantSlug}/start`, {}, token);
      
      if (response.data.qr) {
        setQrCode(response.data.qr);
        setBaileysStatus('QR_PENDING');
      }
      
      setBaileysStatus(response.data.status);
    } catch (err: any) {
      console.error('Error connecting Baileys:', err);
      alert('Error al conectar: ' + (err.message || 'Error desconocido'));
    } finally {
      setIsConnecting(false);
    }
  };

  const disconnectBaileys = async () => {
    const token = storage.getItem<string>('token');
    if (!token) {
      router.push('/login');
      return;
    }

    try {
      await api.post(`/whatsapp/baileys/${tenantSlug}/stop`, {}, token);
      setBaileysStatus('DISCONNECTED');
      setQrCode(null);
    } catch (err: any) {
      console.error('Error disconnecting Baileys:', err);
    }
  };

  // Listen for WebSocket events
  useState(() => {
    if (typeof window !== 'undefined') {
      const { socket } = (window as any);
      if (socket) {
        socket.on('baileys:qr', (data: any) => {
          if (data.tenantId === tenantSlug) {
            setQrCode(data.qr);
            setBaileysStatus('QR_PENDING');
          }
        });
        socket.on('baileys:connected', (data: any) => {
          if (data.tenantId === tenantSlug) {
            setBaileysStatus('CONNECTED');
            setQrCode(null);
          }
        });
        socket.on('baileys:disconnected', (data: any) => {
          if (data.tenantId === tenantSlug) {
            setBaileysStatus('DISCONNECTED');
          }
        });
      }
    }
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => router.push(`/${tenantSlug}/agents`)}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Nuevo Agente</h1>
          <p className="text-muted-foreground">
            Configura tu agente de atención por WhatsApp
          </p>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-5">
          <TabsTrigger value="whatsapp">
            <Bot className="mr-2 h-4 w-4" />
            WhatsApp
          </TabsTrigger>
          <TabsTrigger value="identity">
            <Bot className="mr-2 h-4 w-4" />
            Identidad
          </TabsTrigger>
          <TabsTrigger value="business">
            <Building2 className="mr-2 h-4 w-4" />
            Empresa
          </TabsTrigger>
          <TabsTrigger value="hours">
            <Clock className="mr-2 h-4 w-4" />
            Horarios
          </TabsTrigger>
          <TabsTrigger value="knowledge">
            <HelpCircle className="mr-2 h-4 w-4" />
            Conocimiento
          </TabsTrigger>
        </TabsList>

        {/* WhatsApp Configuration */}
        <TabsContent value="whatsapp">
          <Card>
            <CardHeader>
              <CardTitle>Configuración de WhatsApp</CardTitle>
              <CardDescription>
                Ingresa los datos de tu WhatsApp Business API de Meta
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Connection Type Selector */}
              <div className="space-y-2">
                <Label>Tipo de Conexión</Label>
                <Select
                  value={config.connectionType}
                  onValueChange={(value: 'CLOUD_API' | 'BAILEYS') => {
                    updateConfig('connectionType', value);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CLOUD_API">
                      <div className="flex flex-col">
                        <span>WhatsApp Cloud API (Oficial)</span>
                        <span className="text-xs text-muted-foreground">Requiere cuenta de desarrollador de Meta</span>
                      </div>
                    </SelectItem>
                    <SelectItem value="BAILEYS">
                      <div className="flex flex-col">
                        <span>API No Oficial (Baileys)</span>
                        <span className="text-xs text-muted-foreground">Gratis, escanea QR desde el celular</span>
                      </div>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Baileys Connection Panel */}
              {config.connectionType === 'BAILEYS' && (
                <div className="border rounded-lg p-4 space-y-4 bg-muted/30">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-medium">Conexión WhatsApp</h4>
                      <p className="text-sm text-muted-foreground">
                        Estado: <Badge variant={baileysStatus === 'CONNECTED' ? 'default' : 'secondary'}>
                          {baileysStatus}
                        </Badge>
                      </p>
                    </div>
                    {baileysStatus !== 'CONNECTED' && (
                      <Button 
                        onClick={connectBaileys} 
                        disabled={isConnecting}
                      >
                        {isConnecting ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Conectando...
                          </>
                        ) : (
                          'Escanear QR'
                        )}
                      </Button>
                    )}
                    {baileysStatus === 'CONNECTED' && (
                      <Button 
                        variant="destructive" 
                        onClick={disconnectBaileys}
                      >
                        Desconectar
                      </Button>
                    )}
                  </div>

                  {qrCode && baileysStatus === 'QR_PENDING' && (
                    <div className="flex flex-col items-center justify-center p-4 bg-white rounded-lg">
                      <p className="text-sm text-muted-foreground mb-4">
                        Escanea este código QR con tu WhatsApp
                      </p>
                      <img 
                        src={`https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(qrCode)}`} 
                        alt="QR Code"
                        className="border-2 border-black rounded"
                      />
                    </div>
                  )}

                  <div className="text-xs text-muted-foreground">
                    <p>Cómo conectar:</p>
                    <ol className="list-decimal list-inside space-y-1">
                      <li>Abre WhatsApp en tu teléfono</li>
                      <li>Ve a Ajustes {'>'} Dispositivos vinculados</li>
                      <li>Toca "Vincular dispositivo"</li>
                      <li>Escanea el código QR mostrado arriba</li>
                    </ol>
                  </div>
                </div>
              )}

              {/* Cloud API Form */}
              {config.connectionType === 'CLOUD_API' && (
                <>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="phoneNumberId">Phone Number ID *</Label>
                  <Input
                    id="phoneNumberId"
                    value={config.phoneNumberId}
                    onChange={e => updateConfig('phoneNumberId', e.target.value)}
                    placeholder="123456789012345"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phoneNumber">Número de Teléfono</Label>
                  <Input
                    id="phoneNumber"
                    value={config.phoneNumber}
                    onChange={e => updateConfig('phoneNumber', e.target.value)}
                    placeholder="+52 55 1234 5678"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="accessToken">Access Token *</Label>
                <Input
                  id="accessToken"
                  type="password"
                  value={config.accessToken}
                  onChange={e => updateConfig('accessToken', e.target.value)}
                  placeholder="EAAxxxxxxxxxxxxxxxxx"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="webhookVerifyToken">Webhook Verify Token *</Label>
                <Input
                  id="webhookVerifyToken"
                  value={config.webhookVerifyToken}
                  onChange={e => updateConfig('webhookVerifyToken', e.target.value)}
                  placeholder="mi_token_secreto"
                />
              </div>

              <div className="bg-muted/50 p-4 rounded-lg">
                <h4 className="font-medium mb-2">Cómo obtener estos datos:</h4>
                <ol className="text-sm text-muted-foreground space-y-1 list-decimal list-inside">
                  <li>Ve a developers.facebook.com</li>
                  <li>Crea una app de WhatsApp Business</li>
                  <li>En WhatsApp {'>'} API Setup encontrarás el Phone Number ID y Token</li>
                  <li>Configura el webhook con tu verify token</li>
                </ol>
              </div>
                </>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="agentMode">Modo del Agente</Label>
                  <Select
                    value={config.agentMode}
                    onValueChange={(value: 'FULL' | 'LIMITED') => {
                      updateConfig('agentMode', value);
                      // Reset tools to default when mode changes
                      resetToolsToDefault();
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="LIMITED">
                        <div className="flex flex-col">
                          <span>Limitado</span>
                          <span className="text-xs text-muted-foreground">Solo responde mensajes</span>
                        </div>
                      </SelectItem>
                      <SelectItem value="FULL">
                        <div className="flex flex-col">
                          <span>Completo</span>
                          <span className="text-xs text-muted-foreground">Ejecuta código y herramientas</span>
                        </div>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* PLAN #4: Configuración de Herramientas */}
              <div className="space-y-4 pt-4 border-t">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-medium">Configuración de Herramientas</h4>
                    <p className="text-sm text-muted-foreground">
                      Modo actual: <Badge variant="secondary">{config.agentMode === 'LIMITED' ? 'Limitado' : 'Completo'}</Badge>
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={resetToolsToDefault}>
                    Restablecer valores por defecto
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Herramientas Permitidas */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <Badge variant="default" className="bg-green-500">Permitidas</Badge>
                        Herramientas permitidas
                      </CardTitle>
                      <CardDescription className="text-xs">
                        {config.allowedTools.length > 0
                          ? 'Selecciona herramientas específicas (vacío = usa las del modo)'
                          : 'Usará las herramientas por defecto del modo'
                        }
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 max-h-60 overflow-y-auto">
                      {getToolsForMode(config.agentMode).map(tool => {
                        const isAllowed = config.allowedTools.includes(tool.value);
                        return (
                          <div key={tool.value} className="flex items-start gap-2 p-2 rounded hover:bg-muted/50">
                            <input
                              type="checkbox"
                              id={`allow-${tool.value}`}
                              checked={isAllowed}
                              onChange={() => toggleAllowedTool(tool.value)}
                              className="mt-0.5 rounded"
                            />
                            <div className="flex-1">
                              <label htmlFor={`allow-${tool.value}`} className="text-sm font-medium cursor-pointer">
                                {tool.label}
                              </label>
                              <p className="text-xs text-muted-foreground">{tool.description}</p>
                            </div>
                          </div>
                        );
                      })}
                    </CardContent>
                  </Card>

                  {/* Herramientas Bloqueadas */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <Badge variant="destructive">Bloqueadas</Badge>
                        Herramientas bloqueadas
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Estas herramientas no podrán ser usadas por el agente
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 max-h-60 overflow-y-auto">
                      {FULL_MODE_TOOLS.map(tool => {
                        const isBlocked = config.blockedTools.includes(tool.value);
                        const isInMode = getToolsForMode(config.agentMode).some(t => t.value === tool.value);
                        return (
                          <div key={tool.value} className={`flex items-start gap-2 p-2 rounded hover:bg-muted/50 ${!isInMode ? 'opacity-50' : ''}`}>
                            <input
                              type="checkbox"
                              id={`block-${tool.value}`}
                              checked={isBlocked}
                              onChange={() => toggleBlockedTool(tool.value)}
                              disabled={!isInMode}
                              className="mt-0.5 rounded"
                            />
                            <div className="flex-1">
                              <label htmlFor={`block-${tool.value}`} className="text-sm font-medium cursor-pointer">
                                {tool.label}
                              </label>
                              <p className="text-xs text-muted-foreground">
                                {tool.description}
                                {!isInMode && ' (No disponible en este modo)'}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </CardContent>
                  </Card>
                </div>

                <div className="bg-blue-50 dark:bg-blue-950/20 p-3 rounded-lg text-sm">
                  <p className="font-medium text-blue-900 dark:text-blue-100 mb-1">💡 Información</p>
                  <ul className="text-blue-800 dark:text-blue-200 space-y-1 text-xs">
                    <li>• <strong>Modo Limitado:</strong> Solo permite herramientas seguras (lectura, consulta)</li>
                    <li>• <strong>Modo Completo:</strong> Permite todas las herramientas incluidas ejecución de código</li>
                    <li>• Si no seleccionas herramientas permitidas, se usarán las del modo por defecto</li>
                    <li>• Las herramientas bloqueadas tienen prioridad sobre las permitidas</li>
                  </ul>
                </div>
              </div>

              <div className="bg-muted/50 p-4 rounded-lg">
                <h4 className="font-medium mb-2">Cómo obtener estos datos:</h4>
                <ol className="text-sm text-muted-foreground space-y-1 list-decimal list-inside">
                  <li>Ve a developers.facebook.com</li>
                  <li>Crea una app de WhatsApp Business</li>
                  <li>En WhatsApp {'>'} API Setup encontrarás el Phone Number ID y Token</li>
                  <li>Configura el webhook con tu verify token</li>
                </ol>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Agent Identity */}
        <TabsContent value="identity">
          <Card>
            <CardHeader>
              <CardTitle>Identidad del Agente</CardTitle>
              <CardDescription>
                Define cómo se presenta y comunica tu agente
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="agentName">Nombre del Agente</Label>
                  <Input
                    id="agentName"
                    value={config.agentName}
                    onChange={e => updateConfig('agentName', e.target.value)}
                    placeholder="Asistente Virtual"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="agentLanguage">Idioma</Label>
                  <Select
                    value={config.agentLanguage}
                    onValueChange={value => updateConfig('agentLanguage', value)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="es">Español</SelectItem>
                      <SelectItem value="en">English</SelectItem>
                      <SelectItem value="pt">Português</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="agentRole">Rol del Agente</Label>
                  <Select
                    value={config.agentRole}
                    onValueChange={value => updateConfig('agentRole', value)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecciona un rol" />
                    </SelectTrigger>
                    <SelectContent>
                      {AGENT_ROLES.map(role => (
                        <SelectItem key={role.value} value={role.value}>
                          {role.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="agentStyle">Estilo de Comunicación</Label>
                  <Select
                    value={config.agentStyle}
                    onValueChange={value => updateConfig('agentStyle', value)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {AGENT_STYLES.map(style => (
                        <SelectItem key={style.value} value={style.value}>
                          {style.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Business Information */}
        <TabsContent value="business">
          <Card>
            <CardHeader>
              <CardTitle>Información Empresarial</CardTitle>
              <CardDescription>
                Datos de tu empresa que el agente usará para responder
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="businessName">Nombre de la Empresa</Label>
                  <Input
                    id="businessName"
                    value={config.businessName}
                    onChange={e => updateConfig('businessName', e.target.value)}
                    placeholder="Mi Empresa S.A."
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="businessType">Rubro</Label>
                  <Select
                    value={config.businessType}
                    onValueChange={value => updateConfig('businessType', value)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecciona un rubro" />
                    </SelectTrigger>
                    <SelectContent>
                      {BUSINESS_TYPES.map(type => (
                        <SelectItem key={type.value} value={type.value}>
                          {type.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="businessDescription">Descripción de la Empresa</Label>
                <Textarea
                  id="businessDescription"
                  value={config.businessDescription}
                  onChange={e => updateConfig('businessDescription', e.target.value)}
                  placeholder="Describe tu empresa, qué productos o servicios ofrece..."
                  rows={4}
                />
              </div>

              {/* Policies */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <Label>Políticas</Label>
                  <Button variant="outline" size="sm" onClick={addPolicy}>
                    <Plus className="mr-2 h-4 w-4" />
                    Agregar Política
                  </Button>
                </div>

                {config.businessPolicies.length === 0 ? (
                  <div className="text-sm text-muted-foreground text-center py-4 border rounded-lg">
                    No hay políticas definidas. Agrega políticas de devolución, garantía, etc.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {config.businessPolicies.map((policy, index) => (
                      <div key={index} className="border rounded-lg p-4 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <Input
                            value={policy.title}
                            onChange={e => updatePolicy(index, 'title', e.target.value)}
                            placeholder="Título de la política"
                            className="flex-1"
                          />
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => removePolicy(index)}
                            className="text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                        <Textarea
                          value={policy.description}
                          onChange={e => updatePolicy(index, 'description', e.target.value)}
                          placeholder="Descripción de la política..."
                          rows={2}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Business Hours */}
        <TabsContent value="hours">
          <Card>
            <CardHeader>
              <CardTitle>Horarios de Atención</CardTitle>
              <CardDescription>
                Define cuándo tu agente puede atender consultas
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {DAYS.map(day => (
                  <div key={day} className="flex items-center gap-4">
                    <div className="w-28">
                      <Badge variant="outline">{DAY_LABELS[day]}</Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <Input
                        type="time"
                        value={config.businessHours[day]?.open || '09:00'}
                        onChange={e => updateBusinessHours(day, 'open', e.target.value)}
                        className="w-32"
                        disabled={config.businessHours[day]?.closed}
                      />
                      <span className="text-muted-foreground">a</span>
                      <Input
                        type="time"
                        value={config.businessHours[day]?.close || '18:00'}
                        onChange={e => updateBusinessHours(day, 'close', e.target.value)}
                        className="w-32"
                        disabled={config.businessHours[day]?.closed}
                      />
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.businessHours[day]?.closed || false}
                        onChange={e => updateBusinessHours(day, 'closed', e.target.checked)}
                        className="rounded"
                      />
                      <span className="text-sm text-muted-foreground">Cerrado</span>
                    </label>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Knowledge Base */}
        <TabsContent value="knowledge">
          <Card>
            <CardHeader>
              <CardTitle>Base de Conocimiento</CardTitle>
              <CardDescription>
                Instrucciones y FAQs para que el agente responda mejor
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="agentInstructions">Instrucciones Personalizadas</Label>
                <Textarea
                  id="agentInstructions"
                  value={config.agentInstructions}
                  onChange={e => updateConfig('agentInstructions', e.target.value)}
                  placeholder="Ej: Siempre sé amable y profesional. Si no sabes algo, ofrece conectar con un humano. Nunca des precios exactos sin confirmar stock..."
                  rows={6}
                />
                <p className="text-xs text-muted-foreground">
                  Instrucciones específicas sobre cómo debe comportarse el agente
                </p>
              </div>

              {/* FAQs */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <Label>Preguntas Frecuentes (FAQs)</Label>
                  <Button variant="outline" size="sm" onClick={addFaq}>
                    <Plus className="mr-2 h-4 w-4" />
                    Agregar FAQ
                  </Button>
                </div>

                {config.faq.length === 0 ? (
                  <div className="text-sm text-muted-foreground text-center py-4 border rounded-lg">
                    No hay FAQs definidas. Agrega preguntas comunes y sus respuestas.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {config.faq.map((item, index) => (
                      <div key={index} className="border rounded-lg p-4 space-y-3">
                        <div className="flex items-start justify-between">
                          <span className="text-sm font-medium">FAQ #{index + 1}</span>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => removeFaq(index)}
                            className="text-destructive h-8 w-8"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                        <div className="space-y-2">
                          <Input
                            value={item.question}
                            onChange={e => updateFaq(index, 'question', e.target.value)}
                            placeholder="Pregunta"
                          />
                          <Textarea
                            value={item.answer}
                            onChange={e => updateFaq(index, 'answer', e.target.value)}
                            placeholder="Respuesta"
                            rows={2}
                          />
                          <Input
                            value={item.keywords?.join(', ') || ''}
                            onChange={e => updateFaq(index, 'keywords', e.target.value.split(',').map(k => k.trim()).filter(Boolean))}
                            placeholder="Palabras clave (separadas por coma)"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Save Button */}
      <div className="flex justify-end gap-4">
        <Button variant="outline" onClick={() => router.push(`/${tenantSlug}/agents`)}>
          Cancelar
        </Button>
        <Button onClick={handleSave} disabled={isLoading}>
          {isLoading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Guardando...
            </>
          ) : (
            <>
              <Save className="mr-2 h-4 w-4" />
              Crear Agente
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
