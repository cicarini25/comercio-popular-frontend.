import React, { FormEvent, useEffect, useRef, useState } from 'react';
import { Bot, ExternalLink, MessageSquare, Send, User as UserIcon, X } from 'lucide-react';
import { API_BASE_URL, getAuthToken } from '../../services/api';
import { Product } from '../../types';
import './PrometheusChatPreview.css';

type ChatRole = 'user' | 'assistant';

interface ChatMessage {
  id: string;
  role: ChatRole;
  text: string;
  quickReplies?: string[];
  products?: Product[];
  requiresHuman?: boolean;
  timestamp: string;
}

interface ApiResponse {
  message: string;
  quickReplies?: string[];
  products?: Product[];
  requiresHuman?: boolean;
}

export interface PrometheusChatPreviewProps {
  user?: { id?: string; name?: string } | null;
  products?: Product[];
  onSelectProduct?: (product: Product) => void;
  mockMode?: boolean;
  apiBaseUrl?: string;
}

const QUICK_REPLIES = [
  'Encontrar um produto',
  'Consultar entrega e frete',
  'Rastrear meu pedido',
  'Falar com atendimento',
];

const timeNow = () =>
  new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

const id = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function mockAnswer(text: string, products: Product[]): ApiResponse {
  const normalized = text.toLowerCase();
  if (normalized.includes('produto') || normalized.includes('comprar') || normalized.includes('oferta')) {
    return {
      message: products.length
        ? `Encontrei ${Math.min(products.length, 3)} opção(ões) no catálogo. Posso ajudar a comparar.`
        : 'Encontrei opções no catálogo. No modo real, esta pesquisa será feita no PostgreSQL.',
      products: products.slice(0, 3),
      quickReplies: ['Consultar entrega', 'Ver outras opções', 'Falar com atendimento'],
    };
  }
  if (normalized.includes('entrega') || normalized.includes('frete') || normalized.includes('envio')) {
    return {
      message: 'O prazo e o valor do frete dependem do produto e do CEP. No modo real, a PROMETHEUS consultará as condições disponíveis.',
      quickReplies: ['Encontrar um produto', 'Rastrear meu pedido', 'Falar com atendimento'],
    };
  }
  if (normalized.includes('pedido') || normalized.includes('rastre')) {
    return {
      message: 'No modo real, esta consulta exigirá autenticação e será feita diretamente na tabela de encomendas.',
      quickReplies: ['Entrar', 'Falar com atendimento'],
    };
  }
  if (normalized.includes('atendimento') || normalized.includes('humano') || normalized.includes('whatsapp')) {
    return {
      message: 'Claro. Pode falar diretamente com a equipa do Comércio Popular através do WhatsApp.',
      requiresHuman: true,
      quickReplies: ['Voltar ao catálogo'],
    };
  }
  return {
    message: 'Posso ajudar com produtos, preços, disponibilidade, entrega, encomendas e atendimento.',
    quickReplies: QUICK_REPLIES,
  };
}

export const PrometheusChatPreview: React.FC<PrometheusChatPreviewProps> = ({
  user,
  products = [],
  onSelectProduct,
  mockMode = true,
  apiBaseUrl = API_BASE_URL,
}) => {
  const [open, setOpen] = useState(true);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Olá! Eu sou a PROMETHEUS. Posso ajudar a encontrar produtos, esclarecer dúvidas e acompanhar a sua compra.',
      quickReplies: QUICK_REPLIES,
      timestamp: timeNow(),
    },
  ]);
  const endRef = useRef<HTMLDivElement | null>(null);
  const conversationId = useRef(crypto.randomUUID?.() || id('conversation'));

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busy]);

  async function ask(text: string) {
    const value = text.trim();
    if (!value || busy) return;

    setInput('');
    setBusy(true);
    setMessages((current) => [
      ...current,
      { id: id('user'), role: 'user', text: value, timestamp: timeNow() },
    ]);

    try {
      const response = mockMode
        ? await new Promise<ApiResponse>((resolve) => setTimeout(() => resolve(mockAnswer(value, products)), 500))
        : await callApi(value);

      setMessages((current) => [
        ...current,
        {
          id: id('assistant'),
          role: 'assistant',
          text: response.message,
          quickReplies: response.quickReplies,
          products: response.products,
          requiresHuman: response.requiresHuman,
          timestamp: timeNow(),
        },
      ]);
    } catch (error) {
      console.error(error);
      setMessages((current) => [
        ...current,
        {
          id: id('error'),
          role: 'assistant',
          text: 'Não consegui comunicar com a API. Verifique se o backend está ativo e se /api/prometheus/chat está publicado.',
          quickReplies: ['Tentar novamente', 'Falar com atendimento'],
          requiresHuman: true,
          timestamp: timeNow(),
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function callApi(message: string): Promise<ApiResponse> {
    const token = getAuthToken();
    const response = await fetch(`${apiBaseUrl}/api/prometheus/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        message,
        conversationId: conversationId.current,
        context: { currentPage: window.location.pathname },
      }),
      signal: AbortSignal.timeout(25000),
    });
    const data = (await response.json().catch(() => null)) as ApiResponse | null;
    if (!response.ok || !data?.message) throw new Error(`API ${response.status}`);
    return data;
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void ask(input);
  };

  const whatsappUrl = 'https://wa.me/5541996184115?text=Ol%C3%A1%2C%20preciso%20de%20ajuda.';

  if (!open) {
    return (
      <button className="prometheus-launcher" type="button" onClick={() => setOpen(true)} aria-label="Abrir PROMETHEUS">
        <MessageSquare size={24} />
      </button>
    );
  }

  return (
    <section className="prometheus-preview" aria-label="Chat PROMETHEUS">
      <header className="prometheus-header">
        <div className="prometheus-brand">
          <img src="/images/prometheus-logo.png" alt="PROMETHEUS" />
          <div><strong>PROMETHEUS</strong><small>{mockMode ? 'Modo demonstração' : 'API Node.js ligada'}</small></div>
        </div>
        <button type="button" onClick={() => setOpen(false)} aria-label="Fechar"><X size={18} /></button>
      </header>

      <div className="prometheus-messages">
        {messages.map((message) => (
          <div className={`prometheus-row ${message.role}`} key={message.id}>
            <div className="prometheus-bubble">
              <span className="prometheus-meta">
                {message.role === 'user' ? <UserIcon size={12} /> : <Bot size={12} />}
                {message.role === 'user' ? 'Você' : 'PROMETHEUS'} · {message.timestamp}
              </span>
              <p>{message.text}</p>
              {message.products?.map((product) => (
                <button className="prometheus-product" type="button" key={product.id} onClick={() => onSelectProduct?.(product)}>
                  <img src={product.images?.[0]} alt="" />
                  <span><strong>{product.title}</strong><small>Ver detalhes</small></span>
                </button>
              ))}
              {message.quickReplies?.length ? (
                <div className="prometheus-quick-replies">
                  {message.quickReplies.map((reply) => <button type="button" key={reply} onClick={() => void ask(reply)}>{reply}</button>)}
                </div>
              ) : null}
              {message.requiresHuman ? <a className="prometheus-whatsapp" href={whatsappUrl} target="_blank" rel="noreferrer">Abrir WhatsApp <ExternalLink size={13} /></a> : null}
            </div>
          </div>
        ))}
        {busy && <div className="prometheus-typing"><Bot size={14} /> PROMETHEUS está a consultar o sistema...</div>}
        <div ref={endRef} />
      </div>

      <form className="prometheus-composer" onSubmit={submit}>
        <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Escreva a sua pergunta..." aria-label="Mensagem" />
        <button type="submit" disabled={!input.trim() || busy} aria-label="Enviar"><Send size={18} /></button>
      </form>
      <div className="prometheus-mode">Utilizador: {user?.name || 'visitante'} · {mockMode ? 'respostas simuladas' : 'respostas do backend'}</div>
    </section>
  );
};

export default PrometheusChatPreview;
