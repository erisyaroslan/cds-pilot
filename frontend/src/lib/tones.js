// One colour per kind of thing, used for icons everywhere in the app.
// Class names map to the tone-* rules in index.css.

export const FEATURE_TONES = {
  dashboard: 'tone-indigo',
  documents: 'tone-blue',
  folders: 'tone-amber',
  unfiled: 'tone-orange',
  search: 'tone-violet',
  chat: 'tone-emerald',
  upload: 'tone-sky',
  department: 'tone-rose',
  activity: 'tone-teal',
  workspace: 'tone-teal',
};

export const ENTITY_TONES = {
  PERSON: 'tone-blue',
  ORGANIZATION: 'tone-violet',
  ADDRESS: 'tone-rose',
  LOCATION: 'tone-teal',
  DATE: 'tone-amber',
  EMAIL: 'tone-sky',
  PHONE: 'tone-emerald',
  FAX: 'tone-slate',
  CUSTOM: 'tone-indigo',
};

const FILE_TONES = {
  pdf: 'tone-rose',
  docx: 'tone-blue',
  xlsx: 'tone-emerald',
  txt: 'tone-slate',
  png: 'tone-violet',
  jpg: 'tone-violet',
  jpeg: 'tone-violet',
  tiff: 'tone-violet',
};

export const fileTone = (filename = '') => {
  const ext = filename.includes('.') ? filename.split('.').pop().toLowerCase() : '';
  return FILE_TONES[ext] || 'tone-slate';
};
