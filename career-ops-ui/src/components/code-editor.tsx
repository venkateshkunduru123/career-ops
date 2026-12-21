// Text editor with syntax highlighting for Markdown, YAML and JSON.
import CodeMirror from '@uiw/react-codemirror';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { yaml } from '@codemirror/lang-yaml';
import { EditorView } from '@codemirror/view';
import { useMemo } from 'react';
import type { FileFormat } from '../../shared/types.ts';
import { useTheme } from '../lib/theme.ts';

export function CodeEditor({ value, onChange, format = 'text', readOnly, height = '100%', minHeight, wrap = true }: {
  value: string;
  onChange?: (next: string) => void;
  format?: FileFormat;
  readOnly?: boolean;
  height?: string;
  minHeight?: string;
  wrap?: boolean;
}) {
  const { resolved } = useTheme();
  const extensions = useMemo(() => {
    const list = [];
    if (format === 'markdown') list.push(markdown());
    else if (format === 'yaml') list.push(yaml());
    else if (format === 'json') list.push(json());
    // Tables of data are easier to scan unwrapped; prose is easier wrapped.
    if (wrap && format !== 'tsv') list.push(EditorView.lineWrapping);
    return list;
  }, [format, wrap]);
  return (
    <CodeMirror
      value={value}
      onChange={onChange}
      extensions={extensions}
      theme={resolved}
      readOnly={readOnly}
      editable={!readOnly}
      height={height}
      minHeight={minHeight}
      basicSetup={{ foldGutter: format !== 'text' && format !== 'tsv', highlightActiveLine: !readOnly, autocompletion: false, searchKeymap: true }}
    />
  );
}
