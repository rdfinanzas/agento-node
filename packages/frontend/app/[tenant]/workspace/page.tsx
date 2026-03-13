'use client';

import { useState, useRef, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
  Send,
  Loader2,
  Bot,
  User,
  Code,
  FileText,
  Table,
  Wrench,
  Play,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  Download,
  Upload,
  Sparkles,
} from 'lucide-react';
import { api } from '@/lib/api';
import { storage } from '@/lib/storage';

interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  metadata?: {
    tokensUsed?: number;
    executionTime?: number;
    toolsUsed?: string[];
  };
}

interface Context {
  id: string;
  type: string;
  messages: Message[];
  memory: Record<string, any>;
}

interface Tool {
  id: string;
  name: string;
  description: string;
  status: 'active' | 'inactive';
}

interface Document {
  id: string;
  name: string;
  type: string;
  content: string;
  createdAt: string;
}

interface SpreadsheetData {
  headers: string[];
  rows: string[][];
}

const PROVIDERS = [
  { value: 'openai', label: 'OpenAI (GPT-4)' },
  { value: 'anthropic', label: 'Anthropic (Claude)' },
  { value: 'google', label: 'Google (Gemini)' },
  { value: 'deepseek', label: 'DeepSeek' },
];

export default function WorkspacePage() {
  const params = useParams();
  const router = useRouter();
  const tenantSlug = params?.tenant as string;

  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const [provider, setProvider] = useState('anthropic');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Tools state
  const [tools, setTools] = useState<Tool[]>([]);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [spreadsheet, setSpreadsheet] = useState<SpreadsheetData | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadContext();
    loadTools();
    loadDocuments();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const loadContext = async () => {
    try {
      const token = storage.getItem<string>('token');
      if (!token) return;

      const data = await api.get<Context>('/chat/context', token);
      if (data?.messages) {
        setMessages(data.messages);
      }
    } catch (err) {
      console.error('Error loading context:', err);
    }
  };

  const loadTools = async () => {
    try {
      const token = storage.getItem<string>('token');
      if (!token) return;

      const data = await api.get<Tool[]>('/opencode/tools', token);
      setTools(data || []);
    } catch (err) {
      console.error('Error loading tools:', err);
    }
  };

  const loadDocuments = async () => {
    try {
      const token = storage.getItem<string>('token');
      if (!token) return;

      const data = await api.get<Document[]>('/integrations/documents', token);
      setDocuments(data || []);
    } catch (err) {
      console.error('Error loading documents:', err);
    }
  };

  const sendMessage = async () => {
    if (!inputMessage.trim() || isLoading) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: inputMessage,
      timestamp: new Date().toISOString(),
    };

    setMessages(prev => [...prev, userMessage]);
    setInputMessage('');
    setIsLoading(true);

    try {
      const token = storage.getItem<string>('token');
      if (!token) return;

      const response = await api.post<{ response: string; metadata?: any }>(
        '/chat/message',
        {
          message: inputMessage,
          provider,
          includeContext: true,
        },
        token
      );

      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: response.response,
        timestamp: new Date().toISOString(),
        metadata: response.metadata,
      };

      setMessages(prev => [...prev, assistantMessage]);
    } catch (err: any) {
      console.error('Error sending message:', err);

      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'system',
        content: `Error: ${err.message || 'Error al procesar el mensaje'}`,
        timestamp: new Date().toISOString(),
      };

      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const clearContext = async () => {
    if (!confirm('¿Estás seguro de limpiar el contexto? Se perderá el historial.')) return;

    try {
      const token = storage.getItem<string>('token');
      if (!token) return;

      await api.delete('/chat/context', token);
      setMessages([]);
    } catch (err) {
      console.error('Error clearing context:', err);
    }
  };

  const copyToClipboard = async (text: string, id: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    try {
      const token = storage.getItem<string>('token');
      if (!token) return;

      const response = await api.post<{ id: string; data: SpreadsheetData }>(
        '/integrations/upload',
        formData,
        token
      );

      if (response.data) {
        setSpreadsheet(response.data);
      }

      loadDocuments();
    } catch (err) {
      console.error('Error uploading file:', err);
      alert('Error al subir el archivo');
    }
  };

  const executeCode = async (code: string) => {
    try {
      const token = storage.getItem<string>('token');
      if (!token) return;

      const response = await api.post<{ result: string; error?: string }>(
        '/opencode/execute',
        { code, language: 'javascript' },
        token
      );

      return response;
    } catch (err: any) {
      return { result: '', error: err.message };
    }
  };

  const renderMessage = (message: Message) => {
    const isUser = message.role === 'user';
    const isSystem = message.role === 'system';

    return (
      <div
        key={message.id}
        className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-4`}
      >
        <div
          className={`max-w-[80%] rounded-lg p-4 ${
            isUser
              ? 'bg-primary text-primary-foreground'
              : isSystem
              ? 'bg-destructive/10 text-destructive border border-destructive/20'
              : 'bg-muted'
          }`}
        >
          <div className="flex items-start gap-3">
            {!isUser && (
              <div className="p-1 bg-primary/10 rounded">
                {isSystem ? (
                  <Bot className="h-4 w-4 text-destructive" />
                ) : (
                  <Bot className="h-4 w-4 text-primary" />
                )}
              </div>
            )}
            <div className="flex-1">
              <div className="whitespace-pre-wrap text-sm">{message.content}</div>
              {message.metadata && (
                <div className="flex items-center gap-4 mt-2 pt-2 border-t border-border/50 text-xs opacity-70">
                  {message.metadata.tokensUsed && (
                    <span>Tokens: {message.metadata.tokensUsed}</span>
                  )}
                  {message.metadata.executionTime && (
                    <span>Tiempo: {message.metadata.executionTime}ms</span>
                  )}
                  {message.metadata.toolsUsed && message.metadata.toolsUsed.length > 0 && (
                    <span>Herramientas: {message.metadata.toolsUsed.join(', ')}</span>
                  )}
                </div>
              )}
              <div className="flex items-center justify-between mt-2">
                <span className="text-xs opacity-50">
                  {new Date(message.timestamp).toLocaleTimeString()}
                </span>
                {!isUser && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    onClick={() => copyToClipboard(message.content, message.id)}
                  >
                    {copiedId === message.id ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="h-[calc(100vh-6rem)] flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Workspace</h1>
          <p className="text-muted-foreground">
            Tu asistente inteligente con código, documentos y herramientas
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={provider} onValueChange={setProvider}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PROVIDERS.map(p => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" size="icon" onClick={clearContext}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-4 gap-4 min-h-0">
        {/* Main Chat Area */}
        <div className="col-span-3 flex flex-col">
          <Card className="flex-1 flex flex-col">
            <CardContent className="flex-1 flex flex-col p-4 min-h-0">
              {/* Messages */}
              <div className="flex-1 overflow-y-auto mb-4">
                {messages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full text-center">
                    <Sparkles className="h-12 w-12 text-muted-foreground mb-4" />
                    <h3 className="text-lg font-semibold mb-2">¿En qué puedo ayudarte?</h3>
                    <p className="text-muted-foreground max-w-md">
                      Puedo ayudarte a escribir código, analizar documentos, crear herramientas,
                      trabajar con Excel y mucho más.
                    </p>
                    <div className="grid grid-cols-2 gap-2 mt-6">
                      <Button
                        variant="outline"
                        className="justify-start"
                        onClick={() => setInputMessage('Ayúdame a escribir una función que...')}
                      >
                        <Code className="mr-2 h-4 w-4" />
                        Escribir código
                      </Button>
                      <Button
                        variant="outline"
                        className="justify-start"
                        onClick={() => setInputMessage('Analiza este documento y...')}
                      >
                        <FileText className="mr-2 h-4 w-4" />
                        Analizar documento
                      </Button>
                      <Button
                        variant="outline"
                        className="justify-start"
                        onClick={() => setInputMessage('Crea una herramienta que...')}
                      >
                        <Wrench className="mr-2 h-4 w-4" />
                        Crear herramienta
                      </Button>
                      <Button
                        variant="outline"
                        className="justify-start"
                        onClick={() => setInputMessage('Procesa estos datos de Excel...')}
                      >
                        <Table className="mr-2 h-4 w-4" />
                        Trabajar con Excel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    {messages.map(renderMessage)}
                    <div ref={messagesEndRef} />
                  </>
                )}
              </div>

              {/* Input */}
              <div className="flex gap-2">
                <Textarea
                  value={inputMessage}
                  onChange={e => setInputMessage(e.target.value)}
                  placeholder="Escribe tu mensaje..."
                  className="min-h-[60px] resize-none"
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      sendMessage();
                    }
                  }}
                />
                <Button
                  className="h-[60px] px-4"
                  onClick={sendMessage}
                  disabled={isLoading || !inputMessage.trim()}
                >
                  {isLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Sidebar - Tools & Documents */}
        <div className="col-span-1">
          <Tabs defaultValue="tools" className="h-full">
            <TabsList className="w-full">
              <TabsTrigger value="tools" className="flex-1">
                <Wrench className="mr-2 h-4 w-4" />
                Tools
              </TabsTrigger>
              <TabsTrigger value="files" className="flex-1">
                <FileText className="mr-2 h-4 w-4" />
                Archivos
              </TabsTrigger>
            </TabsList>

            <TabsContent value="tools" className="mt-4">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">Herramientas Disponibles</CardTitle>
                  <CardDescription className="text-xs">
                    {tools.length} herramientas activas
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    {tools.length === 0 ? (
                      <p className="text-xs text-muted-foreground text-center py-4">
                        No hay herramientas configuradas
                      </p>
                    ) : (
                      tools.map(tool => (
                        <div
                          key={tool.id}
                          className="flex items-center justify-between p-2 bg-muted rounded"
                        >
                          <div>
                            <p className="text-sm font-medium">{tool.name}</p>
                            <p className="text-xs text-muted-foreground truncate max-w-[150px]">
                              {tool.description}
                            </p>
                          </div>
                          <Badge
                            variant={tool.status === 'active' ? 'success' : 'secondary'}
                            className="text-xs"
                          >
                            {tool.status}
                          </Badge>
                        </div>
                      ))
                    )}
                  </div>
                </CardContent>
              </Card>

              <Card className="mt-4">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">Crear Herramienta</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-muted-foreground mb-3">
                    Describe la herramienta que necesitas y la crearé automáticamente.
                  </p>
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => setInputMessage('Crea una herramienta que...')}
                  >
                    <Wrench className="mr-2 h-4 w-4" />
                    Nueva Herramienta
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="files" className="mt-4">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">Documentos</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2 mb-4">
                    {documents.length === 0 ? (
                      <p className="text-xs text-muted-foreground text-center py-2">
                        No hay documentos
                      </p>
                    ) : (
                      documents.map(doc => (
                        <div
                          key={doc.id}
                          className="flex items-center gap-2 p-2 bg-muted rounded cursor-pointer hover:bg-muted/80"
                          onClick={() => setInputMessage(`Analiza el documento "${doc.name}" y...`)}
                        >
                          <FileText className="h-4 w-4 text-muted-foreground" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm truncate">{doc.name}</p>
                            <p className="text-xs text-muted-foreground">{doc.type}</p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <label className="cursor-pointer">
                    <input
                      type="file"
                      className="hidden"
                      accept=".xlsx,.xls,.csv,.txt,.md,.json"
                      onChange={handleFileUpload}
                    />
                    <Button variant="outline" className="w-full" asChild>
                      <span>
                        <Upload className="mr-2 h-4 w-4" />
                        Subir Archivo
                      </span>
                    </Button>
                  </label>
                </CardContent>
              </Card>

              {/* Spreadsheet Preview */}
              {spreadsheet && (
                <Card className="mt-4">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-sm">Datos Excel</CardTitle>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        onClick={() => setSpreadsheet(null)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b">
                            {spreadsheet.headers.map((h, i) => (
                              <th key={i} className="p-1 text-left font-medium">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {spreadsheet.rows.slice(0, 5).map((row, i) => (
                            <tr key={i} className="border-b">
                              {row.map((cell, j) => (
                                <td key={j} className="p-1">
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {spreadsheet.rows.length > 5 && (
                        <p className="text-xs text-muted-foreground mt-2 text-center">
                          ...y {spreadsheet.rows.length - 5} filas más
                        </p>
                      )}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full mt-2"
                      onClick={() =>
                        setInputMessage(
                          'Usa los datos del Excel para responder consultas sobre productos, precios y stock.'
                        )
                      }
                    >
                      Usar para consultas
                    </Button>
                  </CardContent>
                </Card>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}
