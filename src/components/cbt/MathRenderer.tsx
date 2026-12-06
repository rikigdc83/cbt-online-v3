import React from 'react';
import katex from 'katex';
import { parseKaTeXSegments } from '../../lib/cbt-rules';

interface MathRendererProps {
  text: string;
  className?: string;
}

export const MathRenderer: React.FC<MathRendererProps> = ({ text, className = '' }) => {
  const segments = React.useMemo(() => parseKaTeXSegments(text), [text]);

  return (
    <span className={`leading-relaxed break-words ${className}`}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return (
            <React.Fragment key={idx}>
              {seg.content.split('\n').map((line, lineIdx, arr) => (
                <React.Fragment key={lineIdx}>
                  {line}
                  {lineIdx < arr.length - 1 && <br />}
                </React.Fragment>
              ))}
            </React.Fragment>
          );
        }

        const html = katex.renderToString(seg.content, {
          displayMode: seg.type === 'block',
          throwOnError: false,
          strict: false,
          trust: false,
        });

        if (seg.type === 'block') {
          return (
            <span
              key={idx}
              className="block my-2 overflow-x-auto text-slate-100"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }

        return (
          <span
            key={idx}
            className="inline-block align-middle mx-0.5 text-slate-100"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </span>
  );
};
