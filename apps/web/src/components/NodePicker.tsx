import { useId, useState } from 'react';
import { KIND_STYLE, searchNodes, type GraphNode, type KnowledgeGraph } from '../lib/knowledgeGraph';

/** Type part of a name, then pick one of the matching nodes. */
export function NodePicker({
  graph,
  label,
  value,
  onChange,
}: {
  graph: KnowledgeGraph;
  label: string;
  value: GraphNode | null;
  onChange: (node: GraphNode | null) => void;
}) {
  const [text, setText] = useState('');
  const listId = useId();
  const matches = text && text !== value?.label ? searchNodes(graph, text) : [];
  return (
    <div className="node-picker">
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={text}
        aria-controls={listId}
        onChange={(e) => {
          setText(e.target.value);
          if (!e.target.value) onChange(null);
        }}
      />
      {matches.length > 0 ? (
        <ul id={listId} className="node-picker-list" aria-label={`${label}: matches`}>
          {matches.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => {
                  setText(n.label);
                  onChange(n);
                }}
              >
                <span className="swatch" style={{ background: KIND_STYLE[n.kind].color }} />
                {n.label} <span className="muted">{KIND_STYLE[n.kind].label}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : text && text !== value?.label ? (
        <p className="muted node-picker-empty">No node matches “{text}” in the selected layers.</p>
      ) : null}
    </div>
  );
}
