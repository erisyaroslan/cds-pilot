import { ReactNodeViewRenderer } from '@tiptap/react';
import Image from '@tiptap/extension-image';
import apiClient from '../api';
import ImageView from '../../components/workspace/ImageView';

export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/gif,image/webp';
export const MAX_IMAGE_MB = 5;

const cache = new Map(); // src -> Promise<object URL>

export const loadWorkspaceImage = (src) => {
  if (!src?.startsWith('/workspace/')) return Promise.resolve(src); // e.g. a pasted web image
  if (!cache.has(src)) {
    const request = apiClient.get(src, { responseType: 'blob' }).then((res) => URL.createObjectURL(res.data));
    request.catch(() => cache.delete(src));
    cache.set(src, request);
  }
  return cache.get(src);
};

export const uploadWorkspaceImage = async (docId, file) => {
  const form = new FormData();
  form.append('file', file);
  const res = await apiClient.post(`/workspace/${docId}/images`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data.src;
};

export const WorkspaceImage = Image.extend({
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
}).configure({ inline: false, allowBase64: false });
