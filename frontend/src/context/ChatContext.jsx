import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import apiClient, { streamPost } from '../lib/api';
import Toaster from '../components/Toaster';

/**
 * The AI assistant conversation lives here, above the pages, so an answer keeps
 * streaming while the user visits other pages. When it finishes elsewhere, a
 * notification pops up.
 */
const ChatContext = createContext(null);

const CHAT_PATH = '/chat';
const TOAST_MS = 8000;

export const ChatProvider = ({ children }) => {
  const location = useLocation();
  const pathRef = useRef(location.pathname);
  useEffect(() => {
    pathRef.current = location.pathname;
  }, [location.pathname]);

  const [conversations, setConversations] = useState(null); // null = loading
  const [historyError, setHistoryError] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [openingId, setOpeningId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [question, setQuestion] = useState('');
  const [toasts, setToasts] = useState([]);

  const dismissToast = useCallback((id) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);

  const notify = useCallback(
    (toast) => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
      setTimeout(() => dismissToast(id), TOAST_MS);
    },
    [dismissToast]
  );

  const refreshConversations = useCallback(
    () =>
      apiClient
        .get('/chats')
        .then((res) => {
          setConversations(Array.isArray(res.data) ? res.data : []);
          setHistoryError(null);
        })
        .catch(() => {
          setConversations((prev) => prev ?? []);
          setHistoryError('Unable to load your chat history.');
        }),
    []
  );

  useEffect(() => {
    refreshConversations();
  }, [refreshConversations]);

  const newConversation = useCallback(() => {
    if (loading) return;
    setActiveId(null);
    setMessages([]);
    setError(null);
    setQuestion('');
  }, [loading]);

  const openConversation = useCallback(
    async (id) => {
      if (loading || id === activeId) return;
      setOpeningId(id);
      setError(null);
      try {
        const res = await apiClient.get(`/chats/${id}`);
        setActiveId(id);
        setMessages(res.data.messages || []);
      } catch (err) {
        setError(err.response?.data?.detail || 'Unable to open this conversation.');
      } finally {
        setOpeningId(null);
      }
    },
    [loading, activeId]
  );

  const deleteConversation = useCallback(
    async (id) => {
      await apiClient.delete(`/chats/${id}`);
      setConversations((prev) => (prev || []).filter((c) => c.id !== id));
      if (id === activeId) {
        setActiveId(null);
        setMessages([]);
      }
    },
    [activeId]
  );

  const ask = useCallback(
    async (text) => {
      const userMessage = text.trim();
      if (!userMessage || loading) return;

      setQuestion('');
      setError(null);
      setMessages((prev) => [
        ...prev,
        { role: 'user', content: userMessage },
        { role: 'assistant', content: '', sources: [], streaming: true },
      ]);
      setLoading(true);

      // The answer being written is always the last message.
      const updateAnswer = (change) =>
        setMessages((prev) => [...prev.slice(0, -1), change(prev[prev.length - 1])]);
      const away = () => pathRef.current !== CHAT_PATH;

      let received = false;
      try {
        await streamPost(
          '/chat/stream',
          { question: userMessage, k: 5, conversation_id: activeId },
          (event) => {
            if (event.type === 'token') {
              received = true;
              updateAnswer((msg) => ({ ...msg, content: msg.content + event.text }));
            } else if (event.type === 'done') {
              updateAnswer((msg) => ({
                ...msg,
                content: event.answer,
                sources: event.sources || [],
                streaming: false,
              }));
              if (event.conversation_id) setActiveId(event.conversation_id);
              if (away()) {
                notify({
                  kind: 'success',
                  title: 'The AI assistant has answered',
                  body: userMessage,
                  link: CHAT_PATH,
                  action: 'View answer',
                });
              }
            } else if (event.type === 'error') {
              throw Object.assign(new Error(event.detail), {
                response: { data: { detail: event.detail } },
              });
            }
          }
        );
        refreshConversations();
      } catch (err) {
        const detail = err.response?.data?.detail || 'The assistant could not answer. Please try again.';
        setError(detail);
        if (received) {
          updateAnswer((msg) => ({ ...msg, streaming: false })); // keep the partial answer
        } else {
          setMessages((prev) => prev.slice(0, -2)); // give the question back to retry
          setQuestion(userMessage);
        }
        if (away()) {
          notify({ kind: 'error', title: 'The AI assistant could not answer', body: detail, link: CHAT_PATH, action: 'Open assistant' });
        }
      } finally {
        setLoading(false);
      }
    },
    [loading, activeId, notify, refreshConversations]
  );

  const value = {
    conversations,
    historyError,
    activeId,
    messages,
    openingId,
    loading,
    error,
    question,
    setQuestion,
    ask,
    newConversation,
    openConversation,
    deleteConversation,
    refreshConversations,
  };

  return (
    <ChatContext.Provider value={value}>
      {children}
      {/* A notice pointing to the page already open has done its job. */}
      <Toaster toasts={toasts.filter((t) => t.link !== location.pathname)} onDismiss={dismissToast} />
    </ChatContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useChat = () => {
  const context = useContext(ChatContext);
  if (!context) throw new Error('useChat must be used inside ChatProvider');
  return context;
};

/** Same as useChat, but returns null outside the provider (e.g. for shared layout parts). */
// eslint-disable-next-line react-refresh/only-export-components
export const useChatStatus = () => useContext(ChatContext);
