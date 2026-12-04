/** @module components/issue-markdown */
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

const components: Components = {
  table: ({ children }) => (
    <div className="issue-table-scroll">
      <table>{children}</table>
    </div>
  ),
};

/** Renders provider Markdown with a scroll area around each table. */
export function IssueMarkdown({ children }: { children: string }) {
  return (
    <Markdown remarkPlugins={[remarkGfm]} components={components}>
      {children}
    </Markdown>
  );
}
