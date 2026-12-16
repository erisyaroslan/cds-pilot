export const fileExtension = (filename = '') =>
  filename.includes('.') ? filename.split('.').pop().toLowerCase() : '';

/** Short uppercase label for a file, e.g. "PDF", "DOCX". */
export const fileTypeLabel = (filename) => {
  const ext = fileExtension(filename);
  return ext === 'jpeg' ? 'JPG' : ext.toUpperCase() || 'FILE';
};
