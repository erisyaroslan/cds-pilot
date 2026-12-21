import { API_BASE_URL } from './api';

// WebSocket address of the live-editing server (http → ws, https → wss).
export const WORKSPACE_SOCKET_URL = `${API_BASE_URL.replace(/^http/, 'ws')}/workspace/ws`;

// Colours for other people's cursors; picked from the person's id so it stays the same.
const PEOPLE_COLORS = ['#2563eb', '#db2777', '#059669', '#d97706', '#7c3aed', '#0891b2', '#dc2626', '#65a30d'];

export const personColor = (id = '') => {
  let n = 0;
  for (const ch of id) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return PEOPLE_COLORS[n % PEOPLE_COLORS.length];
};

// Short fingerprint of the document's content, used to tell whether it changed after filing.
export const contentHash = (text = '') => {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
};

// Permission levels for people outside the owning department.
export const ROLE_LABELS = { edit: 'Can edit', view: 'Can view' };
