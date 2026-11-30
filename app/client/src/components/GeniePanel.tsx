/**
 * Floating Genie assistant: a chat button bottom-right on every page that opens a question panel.
 * Answers show as text, with an optional result table and the generated SQL behind them.
 *
 * API route: POST /api/pdm/genie-ask. The server calls Genie as the app's service principal
 * (no on-behalf-of token), so answers reflect the grants on that principal, not the signed-in user.
 */
import { useState } from 'react';
import { X, MessageCircle, ChevronDown } from 'lucide-react';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sql?: string;
  columns?: string[];
  rows?: unknown[][];
}

// Minimal markdown: render **bold** and - bullets (Genie answers use these).
// Keys below are indexes because the list is rebuilt from the same text each render and never reordered.
function renderRich(text: string) {
  return text
    .split('\n')
    .filter((l) => l.trim().length > 0)
    .map((line, li) => {
      const bullet = /^\s*[-•]\s+/.test(line);
      const clean = line.replace(/^\s*[-•]\s+/, '');
      const nodes = clean.split('**').map((p, i) =>
        // eslint-disable-next-line react/no-array-index-key
        i % 2 === 1 ? <strong key={i}>{p}</strong> : <span key={i}>{p}</span>
      );
      return (
        // eslint-disable-next-line react/no-array-index-key
        <p key={li} className={bullet ? 'pl-4 -indent-4' : ''}>
          {bullet ? '• ' : ''}
          {nodes}
        </p>
      );
    });
}

export function GeniePanel() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [expandedSql, setExpandedSql] = useState<string | null>(null);

  const handleSend = async () => {
    if (!input.trim()) return;
    const q = input;
    setMessages((m) => [...m, { id: `user-${Date.now()}`, role: 'user', content: q }]);
    setInput('');
    setLoading(true);
    try {
      const response = await fetch('/api/pdm/genie-ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q }),
      });
      if (!response.ok) throw new Error('Failed to get response');
      const data = (await response.json()) as { text?: string; sql?: string; columns?: string[]; rows?: unknown[][] };
      setMessages((m) => [
        ...m,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: data.text || 'No response from Genie.',
          sql: data.sql,
          columns: data.columns,
          rows: data.rows,
        },
      ]);
    } catch (err) {
      setMessages((m) => [
        ...m,
        {
          id: `error-${Date.now()}`,
          role: 'assistant',
          content: `Error: ${err instanceof Error ? err.message : 'Unknown error'}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="fixed bottom-6 right-6 p-4 rounded-full shadow-lg text-white transition-opacity z-40 hover:opacity-90"
        style={{ background: 'var(--primary)' }}
        title="Ask Genie about the fleet"
      >
        <MessageCircle className="w-6 h-6" />
      </button>
    );
  }

  return (
    <div className="fixed bottom-6 right-6 w-[460px] h-[640px] max-h-[85vh] z-50 flex flex-col shadow-xl rounded-lg overflow-hidden bg-white border border-border">
      <div
        className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0"
        style={{ background: 'var(--primary)' }}
      >
        <div className="font-semibold text-sm text-white">Genie PdM Assistant</div>
        <button onClick={() => setIsOpen(false)} className="p-1 text-white/80 hover:text-white" title="Close">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-background">
        {messages.length === 0 ? (
          <div className="text-center text-muted-foreground text-sm py-8">
            <p>Ask Genie about the generation fleet.</p>
            <p className="text-xs mt-2">
              e.g. &quot;Which assets are highest risk?&quot; · &quot;Forced outage rate by station&quot;
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`rounded-lg px-3 py-2 text-sm ${msg.role === 'user' ? 'max-w-[80%] bg-primary text-primary-foreground' : msg.content.startsWith('Error:') ? 'max-w-[92%] bg-destructive/10 text-destructive border border-destructive/30' : 'max-w-[92%] bg-white border border-border text-foreground shadow-sm'}`}
              >
                <div className="break-words space-y-1 leading-relaxed">{renderRich(msg.content)}</div>

                {msg.columns && msg.rows && msg.rows.length > 0 && (
                  <div className="mt-2 overflow-x-auto rounded border border-border">
                    <table className="text-xs w-full border-collapse">
                      <thead>
                        <tr className="bg-muted">
                          {msg.columns.map((c) => (
                            <th key={c} className="px-2 py-1 text-left font-semibold whitespace-nowrap">
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {msg.rows.map((r, i) => (
                          // Result rows are never reordered, so index keys are stable.
                          // eslint-disable-next-line react/no-array-index-key
                          <tr key={i} className="border-t border-border">
                            {r.map((v, j) => (
                              // Result cells are SQL scalars, so String() gives their value rather than [object Object].
                              // eslint-disable-next-line react/no-array-index-key
                              <td key={j} className="px-2 py-1 whitespace-nowrap">
                                {v === null || v === undefined ? '—' : String(v as string | number | boolean)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {msg.sql && (
                  <div className="mt-2 pt-2 border-t border-border">
                    <button
                      onClick={() => setExpandedSql(expandedSql === msg.sql ? null : msg.sql || null)}
                      className="text-xs flex items-center gap-1 text-muted-foreground hover:text-foreground"
                    >
                      <ChevronDown
                        className="w-3 h-3"
                        style={{ transform: expandedSql === msg.sql ? 'rotate(180deg)' : undefined }}
                      />
                      View generated SQL
                    </button>
                    {expandedSql === msg.sql && (
                      <pre className="mt-2 text-[11px] bg-muted p-2 rounded overflow-x-auto">{msg.sql}</pre>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
        {loading && (
          <div className="flex justify-start">
            <div className="bg-white border border-border rounded-lg px-3 py-2 text-sm text-muted-foreground">
              Genie is thinking<span className="animate-pulse">...</span>
            </div>
          </div>
        )}
      </div>

      <div className="px-4 py-3 border-t border-border bg-white shrink-0 space-y-2">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSend();
            }
          }}
          placeholder="Ask about the fleet..."
          disabled={loading}
          className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background text-foreground placeholder-muted-foreground resize-none focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-50"
          rows={2}
        />
        <button
          onClick={() => void handleSend()}
          disabled={loading || !input.trim()}
          className="w-full px-3 py-2 text-sm font-medium rounded-md text-white transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
          style={{ background: 'var(--primary)' }}
        >
          {loading ? 'Sending...' : 'Send'}
        </button>
      </div>
    </div>
  );
}
