import { ExternalLink } from 'lucide-react';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { type Action, actions, bindingFor, type Bindings, chromeBinding, defaults, display, optionKey, reserved } from './shortcuts';
import { extension } from './speech';

type Props = { bindings: Bindings; onSave: (next: Bindings) => Promise<void> };

export default function ShortcutSettings({ bindings, onSave }: Props) {
  const [editing, setEditing] = useState<Action>();
  const [candidate, setCandidate] = useState('');
  const [selection, setSelection] = useState<string>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const recorder = useRef<HTMLButtonElement>(null);
  const previous = useRef<Action | undefined>(undefined);
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!extension) return;
    let current = true;
    async function refresh() {
      try {
        const response = await chrome.runtime.sendMessage<unknown, { shortcut?: string; error?: string }>({ type: 'selection-shortcut' });
        if (response?.shortcut === undefined) throw new Error(response?.error ?? 'Could not read Chrome shortcut.');
        if (current) setSelection(chromeBinding(response.shortcut));
      } catch (reason) {
        if (current) setError(String(reason));
      }
    }
    const onFocus = () => void refresh();
    onFocus();
    window.addEventListener('focus', onFocus);
    return () => {
      current = false;
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  useEffect(() => {
    if (editing) {
      previous.current = editing;
      recorder.current?.focus();
    } else if (previous.current) {
      panel.current?.querySelector<HTMLButtonElement>(`[data-action="${previous.current}"]`)?.focus();
    }
  }, [editing]);

  function finish() {
    setEditing(undefined);
    setCandidate('');
    setError('');
  }

  async function save(next: Bindings) {
    if (saving) return;
    if (selection && actions.some((action) => next[action] === selection && next[action] !== bindings[action])) {
      setError('Change Read selection in Chrome before restoring this shortcut.');
      return;
    }
    setSaving(true);
    try {
      await onSave(next);
      finish();
    } catch (reason) {
      setError(`Could not save shortcuts. ${String(reason)}`);
    } finally {
      setSaving(false);
    }
  }

  function record(event: KeyboardEvent) {
    if (!editing || event.key === 'Tab') return;
    if (event.key === 'Escape') {
      event.preventDefault();
      finish();
      return;
    }
    if (event.target !== recorder.current) return;
    event.preventDefault();
    if (saving || event.repeat || ['Shift', 'Alt', 'Control', 'Meta'].includes(event.key)) return;
    const binding = bindingFor(event.nativeEvent);
    const other = actions.find((action) => action !== editing && bindings[action] === binding);
    setCandidate('');
    if (!binding || reserved(binding)) {
      setError('Reserved or unsupported. Try another combination.');
    } else if (binding === selection || other) {
      setError(`Already used by ${other ?? 'Read selection'}.`);
    } else if (binding === candidate) {
      void save({ ...bindings, [editing]: binding });
    } else {
      setError('');
      setCandidate(binding);
    }
  }

  async function editSelection() {
    try {
      const response = await chrome.runtime.sendMessage<unknown, { opened?: boolean; error?: string }>({ type: 'edit-selection-shortcut' });
      if (!response?.opened) throw new Error(response?.error ?? 'Open chrome://extensions/shortcuts manually.');
    } catch (reason) {
      setError(String(reason));
    }
  }

  const conflict = selection && actions.find((action) => bindings[action] === selection);
  const selectionLabel = selection === undefined ? '…' : display(selection) || 'Unset';
  return (
    <section id="shortcuts" ref={panel} aria-label="Keyboard shortcuts" onKeyDown={record}>
      {!editing && error && <p role="alert">{error}</p>}
      {editing ? (
        <>
          <strong>{editing}</strong>
          <p>Hold {optionKey}+Shift or Ctrl+Shift and press a letter, number or arrow.</p>
          <button className="recorder" ref={recorder} aria-live="polite">
            {candidate ? `Repeat ${display(candidate)} to save` : 'Press shortcut'}
          </button>
          {error ? <p role="alert">{error}</p> : <p>Sites or extensions may still use these keys. Esc cancels.</p>}
          <div className="shortcut-tools">
            <button disabled={saving} onClick={finish}>
              Cancel
            </button>
            <button disabled={saving || !bindings[editing]} onClick={() => void save({ ...bindings, [editing]: '' })}>
              Remove
            </button>
          </div>
        </>
      ) : (
        <>
          {conflict && <p role="alert">Read selection also uses the {conflict} shortcut. Change one of them.</p>}
          {actions.map((action) => (
            <button
              key={action}
              data-action={action}
              className="binding"
              disabled={saving || (extension && selection === undefined)}
              onClick={() => {
                setError('');
                setEditing(action);
              }}
            >
              {action}
              <kbd>{display(bindings[action]) || 'Set'}</kbd>
            </button>
          ))}
          <button className="binding" disabled={!extension} onClick={() => void editSelection()} title="Edit in chrome://extensions/shortcuts">
            Read selection{' '}
            <kbd>
              {extension ? selectionLabel : 'In Chrome'} {extension && <ExternalLink />}
            </kbd>
          </button>
          <button className="reset" disabled={saving || (extension && selection === undefined)} onClick={() => void save(defaults)}>
            Reset playback shortcuts
          </button>
        </>
      )}
    </section>
  );
}
