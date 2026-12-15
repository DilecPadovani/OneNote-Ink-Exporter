import { Button } from '@fluentui/react-components';
import { ArrowUpload24Regular, FolderOpen20Regular } from '@fluentui/react-icons';

interface Props {
  disabled: boolean;
  hover: boolean;
  onBrowse: () => void;
}

export function DropZone({ disabled, hover, onBrowse }: Props) {
  return (
    <section className="drop-zone" aria-label="Add OneNote files">
      <div className="drop-icon"><ArrowUpload24Regular /></div>
      <h2>{hover && !disabled ? 'Drop to add to queue' : 'Drag & drop OneNote files'}</h2>
      <p>Drop files anywhere in this window or browse your computer.</p>
      <Button appearance="primary" icon={<FolderOpen20Regular />} disabled={disabled} onClick={onBrowse}>
        Browse files
      </Button>
      <small className="muted">.one · .onetoc2 · .onepkg</small>
    </section>
  );
}
