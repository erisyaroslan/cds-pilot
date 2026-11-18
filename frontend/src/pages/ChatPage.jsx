
import { useState, useEffect, useRef } from 'react';
import Sidebar from '../components/layout/Sidebar';
import Header from '../components/layout/Header';
import {
  Send,
  FileText,
  AlertCircle,
  Sparkles,
  Bot,
  User,
  LoaderCircle,
  MessageSquare,
  BookOpen,
} from 'lucide-react';
import apiClient from '../lib/api';

const suggestedQuestions = [
  'What documents are available in my department?',
  'Summarise the main points of a document.',
  'Find important dates mentioned in the documents.',
];

const formatScore = (score) => {
  const value = Number(score);

  return Number.isFinite(value)
    ? `${(value * 100).toFixed(0)}%`
    : '—';
};

const ChatPage = () => {
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'end',
    });
  }, [messages, loading]);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!question.trim() || loading) return;

    const userMessage = question.trim();

    setQuestion('');
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: userMessage },
    ]);

    setLoading(true);
    setError(null);

    try {
      const res = await apiClient.post('/chat', {
        question: userMessage,
        k: 5,
      });

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.data.answer,
          sources: res.data.sources || [],
          usedModel: res.data.used_model,
        },
      ]);
    } catch (err) {
      const message =
        err.response?.data?.detail ||
        'Failed to get response. Please try again.';

      setError(message);

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content:
            'Sorry, I encountered an error processing your question.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const referencedMessages = messages
    .filter(
      (message) =>
        message.role === 'assistant' &&
        message.sources?.length > 0
    )
    .slice(-5)
    .reverse();

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Sidebar />

      <div className="ml-64 min-w-0">
        <Header />

        <main className="p-6 lg:p-8 h-[calc(100vh-73px)] min-h-[550px] flex flex-col">
          <div className="flex items-center justify-between mb-5 shrink-0">
            <div>
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
                <Sparkles size={15} />
                <span>Intelligent Document Assistant</span>
              </div>

              <h1 className="text-2xl font-semibold tracking-tight">
                AI Assistant
              </h1>

              <p className="text-sm text-muted-foreground mt-1">
                Ask questions and get answers based on your documents.
              </p>
            </div>
          </div>

          <div className="flex-1 flex gap-5 min-h-0">

            {/* Chat Panel */}
            <div className="flex-1 min-w-0 bg-surface border border-border rounded-2xl shadow-sm flex flex-col overflow-hidden">

              {/* Chat Header */}
              <div className="px-5 py-4 border-b border-border flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-surface-hover flex items-center justify-center">
                    <Bot size={21} />
                  </div>

                  <div>
                    <h2 className="text-sm font-semibold">
                      Document Assistant
                    </h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      AI-powered document question answering
                    </p>
                  </div>
                </div>

                <span className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground bg-surface-hover px-3 py-1.5 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Ready to assist
                </span>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-5 space-y-6">

                {messages.length === 0 && (
                  <div className="max-w-lg mx-auto py-8">
                    <div className="w-16 h-16 mx-auto rounded-2xl bg-surface-hover flex items-center justify-center mb-5">
                      <Sparkles size={28} />
                    </div>

                    <div className="text-center mb-8">
                      <h3 className="text-lg font-semibold mb-2">
                        How can I help you?
                      </h3>

                      <p className="text-sm text-muted-foreground leading-relaxed">
                        Ask me anything about your department's documents.
                        I'll retrieve relevant information to help answer
                        your questions.
                      </p>
                    </div>

                    <div className="space-y-3">
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                        Try asking
                      </p>

                      {suggestedQuestions.map((suggestion, index) => (
                        <button
                          key={index}
                          type="button"
                          onClick={() => setQuestion(suggestion)}
                          className="w-full text-left flex items-center gap-3 p-3.5 rounded-xl border border-border hover:bg-surface-hover hover:border-foreground/20 transition-all group"
                        >
                          <MessageSquare
                            size={16}
                            className="text-muted-foreground shrink-0"
                          />

                          <span className="text-sm text-foreground flex-1">
                            {suggestion}
                          </span>

                          <Send
                            size={14}
                            className="text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((msg, index) => {
                  const isUser = msg.role === 'user';

                  return (
                    <div
                      key={index}
                      className={`flex gap-3 ${
                        isUser ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      {!isUser && (
                        <div className="w-9 h-9 rounded-xl bg-surface-hover flex items-center justify-center shrink-0">
                          <Bot size={18} />
                        </div>
                      )}

                      <div
                        className={`max-w-[82%] min-w-0 ${
                          isUser ? 'order-first' : ''
                        }`}
                      >
                        <div
                          className={`rounded-2xl px-4 py-3.5 ${
                            isUser
                              ? 'btn-gradient rounded-tr-sm'
                              : 'bg-surface-hover border border-border rounded-tl-sm'
                          }`}
                        >
                          <p className="text-sm whitespace-pre-wrap leading-relaxed break-words">
                            {msg.content}
                          </p>
                        </div>

                        {!isUser && msg.usedModel && (
                          <p className="text-[11px] text-muted-foreground mt-2 ml-1">
                            Model: {msg.usedModel}
                          </p>
                        )}

                        {!isUser &&
                          msg.sources &&
                          msg.sources.length > 0 && (
                            <div className="mt-3 ml-1">
                              <div className="flex items-center gap-2 mb-2">
                                <BookOpen
                                  size={13}
                                  className="text-muted-foreground"
                                />
                                <span className="text-xs font-medium text-muted-foreground">
                                  {msg.sources.length} referenced document
                                  {msg.sources.length !== 1 ? 's' : ''}
                                </span>
                              </div>

                              <div className="flex flex-wrap gap-2">
                                {msg.sources.map((source, i) => (
                                  <div
                                    key={i}
                                    className="flex items-center gap-2 max-w-full bg-background border border-border rounded-lg px-3 py-2"
                                  >
                                    <FileText
                                      size={14}
                                      className="text-muted-foreground shrink-0"
                                    />

                                    <span className="text-xs text-foreground truncate">
                                      {source.filename}
                                    </span>

                                    <span className="text-[11px] text-muted-foreground shrink-0">
                                      {formatScore(source.score)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                      </div>

                      {isUser && (
                        <div className="w-9 h-9 rounded-xl bg-surface-hover flex items-center justify-center shrink-0">
                          <User size={18} />
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Loading Indicator */}
                {loading && (
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-surface-hover flex items-center justify-center shrink-0">
                      <Bot size={18} />
                    </div>

                    <div className="bg-surface-hover border border-border rounded-2xl rounded-tl-sm px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <LoaderCircle
                          size={15}
                          className="animate-spin text-muted-foreground"
                        />
                        <span className="text-sm text-muted-foreground">
                          Thinking and retrieving documents...
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Error Message */}
              {error && (
                <div className="mx-4 mb-3 p-3 rounded-xl bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/50 flex items-start gap-2">
                  <AlertCircle
                    size={16}
                    className="text-red-600 dark:text-red-400 shrink-0 mt-0.5"
                  />

                  <p className="text-xs text-red-600 dark:text-red-400">
                    {error}
                  </p>
                </div>
              )}

              {/* Message Input */}
              <form
                onSubmit={handleSubmit}
                className="p-4 border-t border-border bg-surface shrink-0"
              >
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ask a question about your documents..."
                    disabled={loading}
                    className="flex-1 min-w-0 h-12 px-4 rounded-xl border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-foreground/10 focus:border-foreground/30 transition-all disabled:opacity-60"
                  />

                  <button
                    type="submit"
                    disabled={loading || !question.trim()}
                    className="btn-gradient w-12 h-12 rounded-xl flex items-center justify-center shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                    aria-label="Send message"
                  >
                    {loading ? (
                      <LoaderCircle
                        size={19}
                        className="animate-spin"
                      />
                    ) : (
                      <Send size={18} />
                    )}
                  </button>
                </div>

                <p className="text-[11px] text-muted-foreground mt-2 px-1">
                  Answers are generated using information retrieved from
                  your department's documents.
                </p>
              </form>
            </div>

            {/* Referenced Documents Panel */}
            <div className="hidden xl:flex w-80 shrink-0 bg-surface border border-border rounded-2xl shadow-sm flex-col overflow-hidden">

              <div className="px-5 py-4 border-b border-border shrink-0">
                <div className="flex items-center gap-2 mb-1">
                  <FileText size={17} />
                  <h2 className="text-sm font-semibold">
                    Referenced Documents
                  </h2>
                </div>

                <p className="text-xs text-muted-foreground">
                  Sources used in AI responses
                </p>
              </div>

              <div className="flex-1 overflow-y-auto p-4">

                {referencedMessages.length === 0 ? (
                  <div className="text-center py-12 px-3">
                    <div className="w-12 h-12 rounded-xl bg-surface-hover flex items-center justify-center mx-auto mb-3">
                      <BookOpen
                        size={21}
                        className="text-muted-foreground"
                      />
                    </div>

                    <h3 className="text-sm font-medium mb-1">
                      No references yet
                    </h3>

                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Documents retrieved by the assistant will appear
                      here after you ask a question.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {referencedMessages.map((msg, msgIndex) => (
                      <div key={msgIndex}>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold text-muted-foreground">
                            Response {referencedMessages.length - msgIndex}
                          </span>

                          <span className="text-[10px] text-muted-foreground">
                            {msg.sources.length} source
                            {msg.sources.length !== 1 ? 's' : ''}
                          </span>
                        </div>

                        <div className="space-y-2">
                          {msg.sources.map((source, i) => (
                            <div
                              key={i}
                              className="p-3 rounded-xl border border-border bg-background hover:bg-surface-hover transition-colors"
                            >
                              <div className="flex items-start gap-2.5 mb-2">
                                <div className="w-8 h-8 rounded-lg bg-surface-hover flex items-center justify-center shrink-0">
                                  <FileText
                                    size={15}
                                    className="text-muted-foreground"
                                  />
                                </div>

                                <div className="flex-1 min-w-0">
                                  <p className="text-xs font-medium text-foreground break-words leading-relaxed">
                                    {source.filename || 'Untitled document'}
                                  </p>

                                  <p className="text-[11px] text-muted-foreground mt-1">
                                    {formatScore(source.score)} relevance
                                  </p>
                                </div>
                              </div>

                              {source.excerpt && (
                                <p className="text-xs text-muted-foreground leading-relaxed line-clamp-4 border-t border-border pt-2 mt-2">
                                  {source.excerpt}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-4 border-t border-border shrink-0">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Sparkles size={14} />
                  <span>Powered by document retrieval and AI</span>
                </div>
              </div>
            </div>

          </div>
        </main>
      </div>
    </div>
  );
};

export default ChatPage;
