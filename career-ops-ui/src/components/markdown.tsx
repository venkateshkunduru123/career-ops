// Rendered Markdown for reports, CVs and agent replies.
//
// Content here can come from job postings and web pages, so it is rendered as
// Markdown only (no raw HTML), and links open in a new tab without a referrer.
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cx } from './ui.tsx';
import { safeHref } from '../lib/format.ts';

export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cx('prose-co', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a({ href, children: label }) {
            const safe = safeHref(href);
            if (!safe) return <span>{label}</span>;
            return (
              <a href={safe} target="_blank" rel="noopener noreferrer">
                {label}
              </a>
            );
          },
          img({ alt }) {
            // Remote images would let a posting track when a report is opened.
            return <span className="text-muted">[image{alt ? `: ${alt}` : ''}]</span>;
          },
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
