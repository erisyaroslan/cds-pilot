import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AtSign,
  Building2,
  Calendar,
  Check,
  Folder,
  FolderCheck,
  FolderPlus,
  Globe,
  LoaderCircle,
  MapPin,
  Phone,
  Printer,
  Sparkles,
  Tag,
  User,
} from 'lucide-react';
import apiClient from '../../lib/api';
import CreateFolderForm from './CreateFolderForm';
import { ENTITY_TONES, FEATURE_TONES } from '../../lib/tones';

const ENTITY_TYPES = {
  PERSON: { label: 'People', icon: User },
  ORGANIZATION: { label: 'Organizations', icon: Building2 },
  ADDRESS: { label: 'Addresses', icon: MapPin },
  LOCATION: { label: 'Locations', icon: Globe },
  DATE: { label: 'Dates', icon: Calendar },
  EMAIL: { label: 'Emails', icon: AtSign },
  PHONE: { label: 'Phone Numbers', icon: Phone },
  FAX: { label: 'Fax Numbers', icon: Printer },
};
const ENTITY_ORDER = Object.keys(ENTITY_TYPES);

const Chip = ({ children }) => (
  <span className="inline-flex max-w-full items-center rounded-md border border-border bg-surface-hover/60 px-2.5 py-1 text-[13px] leading-5 text-foreground break-words select-text">
    {children}
  </span>
);

/** One label/value row: the entity type on the left, values on the right. */
const EntityRow = ({ icon: Icon, label, values, tone = ENTITY_TONES.CUSTOM }) => (
  <div className="grid gap-2 py-4 first:pt-0 last:pb-0 sm:grid-cols-[200px_1fr] sm:gap-6">
    <dt className="flex items-center gap-3 self-start text-sm">
      <span className={`${tone} tone-tile flex h-8 w-8 shrink-0 items-center justify-center rounded-lg`}>
        <Icon size={15} />
      </span>
      <span className="font-medium capitalize">{label}</span>
    </dt>
    <dd className="flex min-w-0 flex-wrap items-center gap-1.5 sm:min-h-8">
      {values.length ? (
        values.map((value) => <Chip key={value}>{value}</Chip>)
      ) : (
        <span className="text-sm text-muted-foreground/80">Not found in this document</span>
      )}
    </dd>
  </div>
);

const Empty = ({ icon: Icon, title, tone = 'tone-slate', children }) => (
  <div className="flex flex-col items-center px-6 py-10 text-center">
    <div className={`${tone} tone-tile mb-3 flex h-11 w-11 items-center justify-center rounded-xl`}>
      <Icon size={20} />
    </div>
    <p className="text-sm font-medium">{title}</p>
    {children && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{children}</p>}
  </div>
);

const StandardEntities = ({ entities }) => {
  const groups = [
    ...ENTITY_ORDER.filter((key) => entities[key]?.length),
    ...Object.keys(entities).filter((key) => !ENTITY_ORDER.includes(key) && entities[key]?.length),
  ];

  if (!groups.length) {
    return (
      <Empty icon={Tag} title="No entities found" tone={ENTITY_TONES.PERSON}>
        The document did not contain any names, organizations, places, dates or contact details.
      </Empty>
    );
  }

  return (
    <dl className="divide-y divide-border">
      {groups.map((key) => (
        <EntityRow
          key={key}
          icon={ENTITY_TYPES[key]?.icon ?? Tag}
          label={ENTITY_TYPES[key]?.label ?? key.toLowerCase()}
          values={entities[key]}
          tone={ENTITY_TONES[key]}
        />
      ))}
    </dl>
  );
};

const CustomEntities = ({ labels, found }) => {
  if (!labels.length) {
    return (
      <Empty icon={Sparkles} title="No custom entities requested" tone={ENTITY_TONES.CUSTOM}>
        Custom entities are the extra details you ask for when uploading, such as an invoice number.
      </Empty>
    );
  }

  return (
    <dl className="divide-y divide-border">
      {labels.map((label) => (
        <EntityRow key={label} icon={Tag} label={label} values={found[label] || []} />
      ))}
    </dl>
  );
};

const FolderRecommendation = ({ docId, currentFolder, initialSuggestion, canEdit, onFiled }) => {
  const [suggestion, setSuggestion] = useState(initialSuggestion);
  const [loadError, setLoadError] = useState(null);
  const [selected, setSelected] = useState(initialSuggestion?.suggested ?? null);
  const [filing, setFiling] = useState(false);
  const [fileError, setFileError] = useState(null);
  const [changing, setChanging] = useState(false);
  const [creating, setCreating] = useState(false);

  const showOptions = !currentFolder || changing;
  const needsFetch = showOptions && suggestion === undefined;

  useEffect(() => {
    if (!needsFetch) return;
    let cancelled = false;
    apiClient
      .post(`/documents/${docId}/suggest-folder`)
      .then((res) => {
        if (cancelled) return;
        setSuggestion(res.data);
        setSelected(res.data?.suggested ?? null);
      })
      .catch((err) => {
        if (cancelled) return;
        setSuggestion(null);
        setLoadError(err.response?.data?.detail || 'Unable to load folder recommendations.');
      });
    return () => {
      cancelled = true;
    };
  }, [docId, needsFetch]);

  const loading = needsFetch;

  const handleFile = async () => {
    if (!selected) return;
    setFiling(true);
    setFileError(null);
    try {
      const res = await apiClient.post(`/documents/${docId}/folder`, { folder: selected });
      setChanging(false);
      onFiled?.(res.data.folder);
    } catch (err) {
      setFileError(err.response?.data?.detail || 'Unable to move the document to this folder.');
    } finally {
      setFiling(false);
    }
  };

  // Create a folder, then file this document into it.
  const handleCreated = async (folder) => {
    setFileError(null);
    setCreating(false);
    setSuggestion(undefined); // refetch later so the new folder is listed
    setSelected(folder.name);
    try {
      const res = await apiClient.post(`/documents/${docId}/folder`, { folder: folder.name });
      setChanging(false);
      onFiled?.(res.data.folder);
    } catch (err) {
      setFileError(
        `Folder "${folder.name}" was created, but the document could not be moved into it: ` +
          (err.response?.data?.detail || 'please try again.')
      );
    }
  };

  const options = suggestion?.suggestions ?? [];

  const createSection = canEdit && !loading && (
    creating ? (
      <div className="animate-fade-in rounded-xl border border-border bg-surface-hover/30 p-5">
        <div className="mb-4 flex items-center gap-2.5">
          <span className={`${FEATURE_TONES.folders} tone-tile flex h-7 w-7 items-center justify-center rounded-md`}>
            <FolderPlus size={14} />
          </span>
          <p className="text-sm font-semibold">New folder</p>
        </div>
        <CreateFolderForm
          submitLabel="Create & move here"
          onCreated={handleCreated}
          onCancel={() => setCreating(false)}
        />
      </div>
    ) : (
      <button
        type="button"
        onClick={() => setCreating(true)}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border p-4 text-sm font-medium text-muted-foreground transition-colors hover:border-muted-foreground/50 hover:bg-surface-hover/40 hover:text-foreground"
      >
        <span className={`${FEATURE_TONES.folders} tone-text`}>
          <FolderPlus size={16} />
        </span>
        None of these fit? Create a new folder
      </button>
    )
  );

  return (
    <div className="space-y-4">
      {currentFolder && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-green-200 bg-green-50 p-4 dark:border-green-900/50 dark:bg-green-950/30">
          <div className="flex items-center gap-3">
            <FolderCheck size={20} className="text-green-600 dark:text-green-400" />
            <p className="text-sm">
              Filed in <span className="font-semibold">{currentFolder}</span>
            </p>
          </div>
          {canEdit && !changing && (
            <button
              type="button"
              onClick={() => setChanging(true)}
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium transition-colors hover:bg-surface-hover"
            >
              Change folder
            </button>
          )}
        </div>
      )}

      {showOptions && (
        <>
          {loading ? (
            <div className="space-y-2" aria-busy="true">
              <p className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
                <LoaderCircle size={15} className="animate-spin" /> Comparing this document with your folders…
              </p>
              {[0, 1, 2].map((i) => (
                <div key={i} className="animate-pulse rounded-xl border border-border p-4">
                  <div className="h-3.5 w-40 rounded bg-surface-hover" />
                  <div className="mt-4 h-1 rounded-full bg-surface-hover" />
                </div>
              ))}
            </div>
          ) : loadError ? (
            <p className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400">
              <AlertCircle size={15} /> {loadError}
            </p>
          ) : options.length === 0 ? (
            <>
              {!creating && (
                <Empty icon={Folder} title="No folders yet" tone={FEATURE_TONES.folders}>
                  {canEdit
                    ? 'Create a folder for this document. Future uploads will be matched against it.'
                    : suggestion?.note || 'No folder recommendation is available for this document.'}
                </Empty>
              )}
              {createSection}
              {fileError && (
                <p className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400">
                  <AlertCircle size={15} /> {fileError}
                </p>
              )}
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {suggestion.suggested
                  ? 'Based on the document content and each folder’s keywords.'
                  : suggestion.note || 'No folder matched well. Choose one manually.'}
              </p>

              <div className="space-y-2">
                {options.map((opt) => {
                  const isSelected = selected === opt.folder;
                  const percent = Math.min(100, Math.round(opt.score * 100));
                  return (
                    <button
                      key={opt.folder}
                      type="button"
                      onClick={() => canEdit && setSelected(opt.folder)}
                      aria-pressed={canEdit ? isSelected : undefined}
                      className={`w-full rounded-xl border p-4 text-left transition-colors ${
                        isSelected
                          ? 'border-primary/60 bg-surface-hover/70 ring-1 ring-primary/20'
                          : 'border-border hover:border-muted-foreground/40'
                      } ${canEdit ? '' : 'cursor-default'}`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          {canEdit && (
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                                isSelected
                                  ? 'border-primary bg-primary text-primary-foreground'
                                  : 'border-border'
                              }`}
                            >
                              {isSelected && <Check size={12} strokeWidth={3} />}
                            </span>
                          )}
                          <span className={`${FEATURE_TONES.folders} tone-tile flex h-7 w-7 shrink-0 items-center justify-center rounded-md`}>
                            <Folder size={14} />
                          </span>
                          <span className="truncate text-sm font-semibold">{opt.folder}</span>
                          {suggestion.suggested === opt.folder && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-foreground">
                              <Sparkles size={11} /> Recommended
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                          {percent}% match
                        </span>
                      </div>

                      <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-hover">
                        <div
                          className={`h-full rounded-full transition-[width] duration-500 ${
                            isSelected ? 'bg-primary' : 'bg-muted-foreground/40'
                          }`}
                          style={{ width: `${percent}%` }}
                        />
                      </div>

                      {opt.matched_keywords?.length > 0 && (
                        <p className="mt-2 text-xs text-muted-foreground">
                          Matched keywords: {opt.matched_keywords.join(', ')}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>

              {createSection}

              {fileError && (
                <p className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400">
                  <AlertCircle size={15} /> {fileError}
                </p>
              )}

              {creating ? null : canEdit ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleFile}
                    disabled={!selected || filing || selected === currentFolder}
                    className="btn-gradient inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {filing ? <LoaderCircle size={16} className="animate-spin" /> : <FolderCheck size={16} />}
                    {selected ? `Move to "${selected}"` : 'Select a folder'}
                  </button>
                  {changing && (
                    <button
                      type="button"
                      onClick={() => setChanging(false)}
                      className="rounded-xl border border-border px-5 py-2.5 text-sm font-medium transition-colors hover:bg-surface-hover"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Only the person who uploaded this document can file it.
                </p>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};

/**
 * Tabbed view of a document's extracted entities and folder recommendation.
 * `folderSuggestion` may be passed straight from the upload response; when it
 * is undefined, recommendations are fetched on demand.
 */
const DocumentInsights = ({
  docId,
  entities = {},
  customRequested,
  custom = {},
  folder = null,
  folderSuggestion,
  canEdit = false,
  onFiled,
}) => {
  const [tab, setTab] = useState('entities');
  // Panels stay mounted once opened, so the folder tab keeps its state.
  const [opened, setOpened] = useState({ entities: true });
  const selectTab = (id) => {
    setTab(id);
    setOpened((prev) => ({ ...prev, [id]: true }));
  };

  const customLabels = customRequested?.length ? customRequested : Object.keys(custom);
  const entityCount = Object.values(entities).reduce((n, v) => n + (v?.length || 0), 0);
  const customCount = customLabels.reduce((n, l) => n + (custom[l]?.length || 0), 0);

  const tabs = [
    { id: 'entities', label: 'Extracted Entities', icon: Tag, count: entityCount, tone: 'tone-blue' },
    { id: 'custom', label: 'Custom Entities', icon: Sparkles, count: customCount, tone: ENTITY_TONES.CUSTOM },
    { id: 'folder', label: 'Folder Recommendation', icon: Folder, tone: FEATURE_TONES.folders },
  ];

  return (
    <section className="rounded-2xl border border-border bg-surface shadow-sm">
      <div
        role="tablist"
        aria-label="Document insights"
        className="flex gap-6 overflow-x-auto border-b border-border px-6"
      >
        {tabs.map(({ id, label, icon: Icon, count, tone }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => selectTab(id)}
              className={`-mb-px inline-flex items-center gap-2 whitespace-nowrap border-b-2 py-4 text-sm font-medium transition-colors ${
                active
                  ? 'border-foreground text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <span className={`${tone} tone-text`}>
                <Icon size={16} />
              </span>
              {label}
              {count != null && (
                <span
                  className={`min-w-5 rounded-full px-1.5 py-px text-center text-[11px] font-semibold tabular-nums transition-colors ${
                    active ? 'bg-foreground text-background' : 'bg-surface-hover text-muted-foreground'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="p-6">
        <div role="tabpanel" hidden={tab !== 'entities'} className="animate-fade-in">
          <StandardEntities entities={entities} />
        </div>
        <div role="tabpanel" hidden={tab !== 'custom'} className="animate-fade-in">
          {opened.custom && <CustomEntities labels={customLabels} found={custom} />}
        </div>
        <div role="tabpanel" hidden={tab !== 'folder'} className="animate-fade-in">
          {opened.folder && (
            <FolderRecommendation
              docId={docId}
              currentFolder={folder}
              initialSuggestion={folderSuggestion}
              canEdit={canEdit}
              onFiled={onFiled}
            />
          )}
        </div>
      </div>
    </section>
  );
};

export default DocumentInsights;
