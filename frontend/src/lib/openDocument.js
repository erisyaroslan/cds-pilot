import apiClient from './api';

// Types a browser tab can display. TIFF is converted to PDF by the server.
const VIEWABLE = ['pdf', 'txt', 'png', 'jpg', 'jpeg', 'tiff'];

const extensionOf = (filename = '') =>
  filename.includes('.') ? filename.split('.').pop().toLowerCase() : '';

export const canPreview = (filename) => VIEWABLE.includes(extensionOf(filename));

const readError = async (err) => {
  const data = err.response?.data;
  if (data instanceof Blob) {
    try {
      return JSON.parse(await data.text()).detail;
    } catch {
      return null;
    }
  }
  return data?.detail;
};

/**
 * Fetch a document for showing inside the page (e.g. in an iframe).
 * Returns an object URL; the caller must revoke it with URL.revokeObjectURL.
 */
export const loadDocumentPreview = async (docId) => {
  try {
    const res = await apiClient.get(`/documents/${docId}/file`, { responseType: 'blob' });
    return { url: URL.createObjectURL(res.data), type: res.data.type || '' };
  } catch (err) {
    throw new Error((await readError(err)) || 'Unable to load this document.', { cause: err });
  }
};

/**
 * Open an uploaded document. The file endpoint needs the auth header, so the
 * file is fetched as a blob first. Viewable types open in a new tab; Word and
 * Excel files are downloaded so they open in the user's office app.
 */
export const openDocument = async (docId, filename) => {
  const preview = canPreview(filename);

  // Open the tab now, while still inside the click, so popup blockers allow it.
  const tab = preview ? window.open('', '_blank') : null;
  if (tab) {
    tab.opener = null;
    tab.document.title = filename;
    tab.document.body.textContent = 'Loading document…';
  }

  try {
    const res = await apiClient.get(`/documents/${docId}/file`, {
      params: preview ? {} : { download: true },
      responseType: 'blob',
    });
    const url = URL.createObjectURL(res.data);

    if (tab) {
      tab.location.href = url;
    } else {
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
    }

    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    throw new Error((await readError(err)) || 'Unable to open this document.', { cause: err });
  }
};
