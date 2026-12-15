import { fileTypeLabel } from '../../lib/fileType';
import { fileTone } from '../../lib/tones';

/** File icon tile with the file type printed on it. */
const FileBadge = ({ filename, size = 'md' }) => {
  const dims = size === 'lg' ? 'h-14 w-12 text-[11px]' : 'h-10 w-9 text-[9px]';
  return (
    <div
      className={`${fileTone(filename)} tone-tile relative flex shrink-0 items-end justify-center rounded-lg pb-1.5 font-bold tracking-wide ${dims}`}
      aria-hidden="true"
    >
      <span className="absolute right-0 top-0 h-3 w-3 rounded-bl-md bg-surface opacity-90" />
      {fileTypeLabel(filename)}
    </div>
  );
};

export default FileBadge;
