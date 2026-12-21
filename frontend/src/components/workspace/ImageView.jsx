import { useEffect, useState } from 'react';
import { NodeViewWrapper } from '@tiptap/react';
import { ImageOff, LoaderCircle } from 'lucide-react';
import { loadWorkspaceImage } from '../../lib/editor/images';

/** An image in a shared document. Images need the login token, so they are fetched, not linked. */
const ImageView = ({ node, selected }) => {
  const { src, alt } = node.attrs;
  const [loaded, setLoaded] = useState({ src: null, url: null, failed: false });

  useEffect(() => {
    let active = true;
    loadWorkspaceImage(src)
      .then((url) => active && setLoaded({ src, url, failed: false }))
      .catch(() => active && setLoaded({ src, url: null, failed: true }));
    return () => {
      active = false;
    };
  }, [src]);

  const ready = loaded.src === src;
  return (
    <NodeViewWrapper className="workspace-image" data-drag-handle="">
      {ready && loaded.url ? (
        <img src={loaded.url} alt={alt || ''} className={selected ? 'is-selected' : ''} draggable={false} />
      ) : (
        <span className="flex h-32 items-center justify-center gap-2 rounded-lg border border-dashed border-border text-sm text-muted-foreground">
          {ready && loaded.failed ? (
            <>
              <ImageOff size={16} /> Image could not be loaded
            </>
          ) : (
            <>
              <LoaderCircle size={16} className="animate-spin" /> Loading image…
            </>
          )}
        </span>
      )}
    </NodeViewWrapper>
  );
};

export default ImageView;
