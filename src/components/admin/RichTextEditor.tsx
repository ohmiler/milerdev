'use client';

import { useEditor, useEditorState, EditorContent, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { common, createLowlight } from 'lowlight';
import { TextSelection } from '@tiptap/pm/state';
import {
  Bold,
  Code,
  CornerDownLeft,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  SquareCode,
  Strikethrough,
  Undo2,
  Unlink,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldError } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';

const lowlight = createLowlight(common);

const ALLOWED_LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

export function validateEditorLinkUrl(
  raw: string,
): { ok: true; url: string } | { ok: false; error: string } {
  const url = raw.trim();
  if (!url) {
    return { ok: true, url: '' };
  }

  // Site-relative paths like /courses/react are allowed, but protocol-relative //evil.com is rejected.
  if (url.startsWith('/')) {
    if (url.startsWith('//')) {
      return {
        ok: false,
        error: 'URL ไม่ถูกต้อง กรุณาระบุ http://, https://, mailto: หรือเส้นทางภายในที่ขึ้นต้นด้วย /',
      };
    }
    return { ok: true, url };
  }

  try {
    const parsed = new URL(url);
    if (!ALLOWED_LINK_PROTOCOLS.has(parsed.protocol)) {
      return {
        ok: false,
        error: 'รองรับเฉพาะลิงก์ http://, https://, mailto: หรือเส้นทางภายในที่ขึ้นต้นด้วย /',
      };
    }
    if (parsed.protocol === 'mailto:' && !parsed.pathname.trim()) {
      return {
        ok: false,
        error: 'กรุณาระบุอีเมลหลัง mailto:',
      };
    }
    return { ok: true, url };
  } catch {
    return {
      ok: false,
      error: 'URL ไม่ถูกต้อง กรุณาระบุ http://, https://, mailto: หรือเส้นทางภายในที่ขึ้นต้นด้วย /',
    };
  }
}

interface RichTextEditorProps {
  content: string;
  onChange: (html: string) => void;
  /** id of the visible label; the editable area is a textbox and needs a name. */
  labelledBy: string;
}

const MenuButton = ({
  onClick,
  active,
  disabled,
  title,
  children,
}: {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  title: string;
  children: React.ReactNode;
}) => (
  <Button
    type="button"
    onClick={onClick}
    disabled={disabled}
    title={title}
    aria-label={title}
    variant={active ? 'default' : 'outline'}
    size="sm"
    className="h-9 min-w-9 px-2 text-xs"
    aria-pressed={active === undefined ? undefined : active}
  >
    {children}
  </Button>
);

function EditorToolbar({
  editor,
  onExitCodeBlock,
  onOpenLinkDialog,
}: {
  editor: Editor;
  onExitCodeBlock: () => void;
  onOpenLinkDialog: () => void;
}) {
  const toolbarState = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      canUndo: current.can().undo(),
      canRedo: current.can().redo(),
      isBold: current.isActive('bold'),
      isItalic: current.isActive('italic'),
      isStrike: current.isActive('strike'),
      isH2: current.isActive('heading', { level: 2 }),
      isH3: current.isActive('heading', { level: 3 }),
      isBulletList: current.isActive('bulletList'),
      isOrderedList: current.isActive('orderedList'),
      isCode: current.isActive('code'),
      isCodeBlock: current.isActive('codeBlock'),
      codeBlockLanguage: (current.getAttributes('codeBlock').language as string | undefined) || '',
      isLink: current.isActive('link'),
      isBlockquote: current.isActive('blockquote'),
    }),
  });

  return (
    <div
      role="toolbar"
      aria-label="เครื่องมือจัดรูปแบบข้อความ"
      className="flex flex-wrap items-center gap-1 border-b border-border bg-muted/60 p-2.5"
    >
      <MenuButton
        onClick={() => editor.chain().focus().undo().run()}
        disabled={!toolbarState.canUndo}
        title="เลิกทำ"
      >
        <Undo2 aria-hidden />
      </MenuButton>
      <MenuButton
        onClick={() => editor.chain().focus().redo().run()}
        disabled={!toolbarState.canRedo}
        title="ทำซ้ำ"
      >
        <Redo2 aria-hidden />
      </MenuButton>

      <div className="mx-1 hidden w-px self-stretch bg-border sm:block" aria-hidden />

      <MenuButton
        onClick={() => editor.chain().focus().toggleBold().run()}
        active={toolbarState.isBold}
        title="ตัวหนา"
      >
        <Bold aria-hidden />
      </MenuButton>
      <MenuButton
        onClick={() => editor.chain().focus().toggleItalic().run()}
        active={toolbarState.isItalic}
        title="ตัวเอียง"
      >
        <Italic aria-hidden />
      </MenuButton>
      <MenuButton
        onClick={() => editor.chain().focus().toggleStrike().run()}
        active={toolbarState.isStrike}
        title="ขีดฆ่า"
      >
        <Strikethrough aria-hidden />
      </MenuButton>

      <div className="mx-1 hidden w-px self-stretch bg-border sm:block" aria-hidden />

      <MenuButton
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        active={toolbarState.isH2}
        title="หัวข้อระดับ 2"
      >
        <Heading2 aria-hidden />
      </MenuButton>
      <MenuButton
        onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        active={toolbarState.isH3}
        title="หัวข้อระดับ 3"
      >
        <Heading3 aria-hidden />
      </MenuButton>

      <div className="mx-1 hidden w-px self-stretch bg-border sm:block" aria-hidden />

      <MenuButton
        onClick={() => editor.chain().focus().toggleBulletList().run()}
        active={toolbarState.isBulletList}
        title="รายการแบบจุด"
      >
        <List aria-hidden />
      </MenuButton>
      <MenuButton
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
        active={toolbarState.isOrderedList}
        title="รายการแบบลำดับ"
      >
        <ListOrdered aria-hidden />
      </MenuButton>

      <div className="mx-1 hidden w-px self-stretch bg-border sm:block" aria-hidden />

      <MenuButton
        onClick={() => editor.chain().focus().toggleCode().run()}
        active={toolbarState.isCode}
        title="โค้ดในบรรทัด"
      >
        <Code aria-hidden />
      </MenuButton>
      <MenuButton
        onClick={() => editor.chain().focus().toggleCodeBlock().run()}
        active={toolbarState.isCodeBlock}
        title="บล็อกโค้ด"
      >
        <SquareCode aria-hidden />
      </MenuButton>
      {toolbarState.isCodeBlock && (
        <>
          <NativeSelect
            value={toolbarState.codeBlockLanguage}
            onChange={(event) => {
              editor.chain().focus().setCodeBlock({ language: event.target.value }).run();
            }}
            size="sm"
            className="h-9 w-auto text-xs"
            aria-label="ภาษาของบล็อกโค้ด"
          >
            <NativeSelectOption value="">อัตโนมัติ</NativeSelectOption>
            <NativeSelectOption value="javascript">JavaScript</NativeSelectOption>
            <NativeSelectOption value="typescript">TypeScript</NativeSelectOption>
            <NativeSelectOption value="tsx">TSX / JSX</NativeSelectOption>
            <NativeSelectOption value="html">HTML</NativeSelectOption>
            <NativeSelectOption value="css">CSS</NativeSelectOption>
            <NativeSelectOption value="python">Python</NativeSelectOption>
            <NativeSelectOption value="bash">Bash / Shell</NativeSelectOption>
            <NativeSelectOption value="sql">SQL</NativeSelectOption>
            <NativeSelectOption value="json">JSON</NativeSelectOption>
          </NativeSelect>
          <MenuButton
            onClick={onExitCodeBlock}
            title="ออกจากบล็อกโค้ด (กด Esc หรือลูกศรลงที่ท้ายบล็อก)"
          >
            <CornerDownLeft aria-hidden />
            <span>ออก</span>
          </MenuButton>
        </>
      )}

      <div className="mx-1 hidden w-px self-stretch bg-border sm:block" aria-hidden />

      <MenuButton
        onClick={onOpenLinkDialog}
        active={toolbarState.isLink}
        title="เพิ่มหรือแก้ไขลิงก์"
      >
        <Link2 aria-hidden />
      </MenuButton>
      {toolbarState.isLink && (
        <MenuButton
          onClick={() => editor.chain().focus().unsetLink().run()}
          title="นำลิงก์ออก"
        >
          <Unlink aria-hidden />
        </MenuButton>
      )}

      <div className="mx-1 hidden w-px self-stretch bg-border sm:block" aria-hidden />

      <MenuButton
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
        active={toolbarState.isBlockquote}
        title="คำอ้างอิง"
      >
        <Quote aria-hidden />
      </MenuButton>
      <MenuButton
        onClick={() => editor.chain().focus().setHorizontalRule().run()}
        title="เส้นคั่นแนวนอน"
      >
        <Minus aria-hidden />
      </MenuButton>
    </div>
  );
}

export default function RichTextEditor({ content, onChange, labelledBy }: RichTextEditorProps) {
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState('');

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        codeBlock: false,
        link: false,
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          target: '_blank',
          rel: 'noopener noreferrer',
        },
      }),
      CodeBlockLowlight.configure({
        lowlight,
        exitOnTripleEnter: true,
        exitOnArrowDown: true,
      }),
    ],
    content: content || '',
    onUpdate: ({ editor }) => {
      onChange(editor.getHTML());
    },
    editorProps: {
      attributes: {
        class: 'min-h-[200px] p-4 text-[0.95rem] leading-7 text-foreground outline-none',
        'aria-labelledby': labelledBy,
        'aria-multiline': 'true',
      },
      handleKeyDown(view, event) {
        const { state } = view;
        const { $from } = state.selection;

        // Find code block depth (handles nested blocks too)
        let cbDepth = -1;
        for (let d = $from.depth; d >= 1; d--) {
          if ($from.node(d).type.name === 'codeBlock') { cbDepth = d; break; }
        }
        if (cbDepth < 0) return false;

        // Reliable position & text via node.textContent
        const cbStart = $from.start(cbDepth);
        const text = $from.node(cbDepth).textContent;
        const offset = $from.pos - cbStart;
        const beforeCursor = text.slice(0, offset);
        const lineStartOff = beforeCursor.lastIndexOf('\n') + 1;

        // Tab -> indent 2 spaces
        if (event.key === 'Tab' && !event.shiftKey) {
          event.preventDefault();
          view.dispatch(state.tr.insertText('  '));
          return true;
        }

        // Shift+Tab -> dedent 2 spaces at current line start
        if (event.key === 'Tab' && event.shiftKey) {
          event.preventDefault();
          const lineText = text.slice(lineStartOff);
          const delPos = cbStart + lineStartOff;
          if (lineText.startsWith('  ')) {
            view.dispatch(state.tr.delete(delPos, delPos + 2));
          } else if (lineText.startsWith(' ')) {
            view.dispatch(state.tr.delete(delPos, delPos + 1));
          }
          return true;
        }

        // Backspace -> if only whitespace before cursor on this line, dedent by 2
        if (event.key === 'Backspace' && !event.shiftKey && !event.metaKey && !event.ctrlKey) {
          if (offset === 0) return false; // very start of code block
          const lineContent = text.slice(lineStartOff, offset);
          if (/^\s+$/.test(lineContent) && lineContent.length >= 2) {
            event.preventDefault();
            view.dispatch(state.tr.delete($from.pos - 2, $from.pos));
            return true;
          }
          return false;
        }

        // Enter -> auto-indent (inherit current line's leading whitespace)
        if (event.key === 'Enter' && !event.shiftKey) {
          const fullLine = text.slice(lineStartOff).split('\n')[0];
          const indentMatch = fullLine.match(/^(\s+)/);
          if (indentMatch && fullLine.trim().length > 0) {
            event.preventDefault();
            view.dispatch(state.tr.insertText('\n' + indentMatch[1]));
            return true;
          }
          // else: let TipTap handle (enables exitOnTripleEnter)
        }

        // Escape -> exit code block (insert paragraph after)
        if (event.key === 'Escape') {
          event.preventDefault();
          const codeBlockEnd = $from.after(cbDepth);
          const tr = state.tr;
          const para = state.schema.nodes.paragraph.create();
          tr.insert(codeBlockEnd, para);
          tr.setSelection(TextSelection.near(tr.doc.resolve(codeBlockEnd + 1)));
          view.dispatch(tr);
          view.focus();
          return true;
        }

        return false;
      },
    },
  });

  useEffect(() => {
    if (editor && content !== editor.getHTML()) {
      editor.commands.setContent(content || '');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content]);

  const exitCodeBlock = useCallback(() => {
    if (!editor || !editor.isActive('codeBlock')) return;
    const { state, view } = editor;
    const { $to } = state.selection;
    let cbDepth = -1;
    for (let d = $to.depth; d >= 1; d--) {
      if ($to.node(d).type.name === 'codeBlock') { cbDepth = d; break; }
    }
    if (cbDepth < 0) return;
    const after = $to.after(cbDepth);
    if (after > state.doc.content.size) return;
    const paragraphNode = state.schema.nodes.paragraph.create();
    const tr = state.tr.insert(after, paragraphNode);
    tr.setSelection(TextSelection.near(tr.doc.resolve(after + 1)));
    view.dispatch(tr);
    view.focus();
  }, [editor]);

  const openLinkDialog = useCallback(() => {
    if (!editor) return;
    setLinkUrl(editor.getAttributes('link').href || '');
    setLinkError('');
    setLinkDialogOpen(true);
  }, [editor]);

  const applyLink = useCallback(() => {
    if (!editor) return;
    const validated = validateEditorLinkUrl(linkUrl);
    if (!validated.ok) {
      setLinkError(validated.error);
      return;
    }
    setLinkError('');
    if (!validated.url) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href: validated.url }).run();
    }
    setLinkDialogOpen(false);
  }, [editor, linkUrl]);

  if (!editor) return null;

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card transition-shadow focus-within:border-ring focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background">
      {/* Toolbar */}
      <EditorToolbar
        editor={editor}
        onExitCodeBlock={exitCodeBlock}
        onOpenLinkDialog={openLinkDialog}
      />

      {/* Editor */}
      <EditorContent editor={editor} />

      {/* TipTap Editor Styles aligned with Design System v2 tokens and learner .lesson-content */}
      <style>{`
        .tiptap {
          outline: none;
          color: color-mix(in srgb, var(--foreground) 88%, var(--background));
        }
        .tiptap p {
          margin: 0.65em 0;
          line-height: 1.8;
        }
        .tiptap h2 {
          font-family: var(--font-display);
          font-size: 1.35rem;
          font-weight: 600;
          color: var(--foreground);
          margin: 1.2em 0 0.5em;
        }
        .tiptap h3 {
          font-family: var(--font-display);
          font-size: 1.1rem;
          font-weight: 600;
          color: var(--foreground);
          margin: 1em 0 0.4em;
        }
        .tiptap ul {
          padding-left: 1.5em;
          margin: 0.5em 0;
          list-style-type: disc;
        }
        .tiptap ol {
          padding-left: 1.5em;
          margin: 0.5em 0;
          list-style-type: decimal;
        }
        .tiptap li {
          margin: 0.35em 0;
          display: list-item;
          line-height: 1.75;
        }
        .tiptap strong {
          color: var(--foreground);
          font-weight: 600;
        }
        .tiptap em {
          color: var(--muted-foreground);
        }
        .tiptap code {
          background: var(--muted);
          border: 1px solid var(--border);
          padding: 0.15em 0.4em;
          border-radius: 6px;
          font-size: max(0.8125rem, 0.875em);
          color: var(--foreground);
          font-family: var(--font-code);
        }
        .tiptap pre {
          background: var(--navy);
          border: 1px solid color-mix(in srgb, var(--gray-400) 28%, transparent);
          color: var(--gray-200);
          padding: 46px 16px 16px;
          border-radius: 12px;
          overflow-x: auto;
          margin: 0.85em 0;
          font-family: var(--font-code);
          font-size: max(0.8125rem, 0.875em);
          line-height: 1.65;
          position: relative;
        }
        .tiptap pre::before {
          content: 'CODE — Tab: ย่อหน้า · Shift+Tab: ลดย่อหน้า · Esc: ออกจากบล็อก';
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          padding: 8px 14px;
          font-size: 0.8125rem;
          line-height: 1.35;
          font-family: var(--font-code);
          color: var(--gray-200);
          background: var(--navy-raised);
          border-bottom: 1px solid color-mix(in srgb, var(--gray-400) 25%, transparent);
          border-radius: 11px 11px 0 0;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          pointer-events: none;
        }
        .tiptap pre code {
          background: none;
          border: 0;
          color: inherit;
          padding: 0;
          border-radius: 0;
          font-size: inherit;
          font-family: inherit;
        }
        .tiptap a {
          color: var(--link);
          text-decoration: underline;
          text-underline-offset: 3px;
          cursor: pointer;
        }
        .tiptap a:hover {
          color: var(--primary-800);
        }
        .tiptap blockquote {
          border: 1px solid var(--border);
          border-radius: 8px;
          padding: 12px 16px;
          margin: 0.75em 0;
          background: var(--muted);
          color: var(--muted-foreground);
          font-style: italic;
        }
        .tiptap hr {
          border: none;
          border-top: 1px solid var(--border);
          margin: 1.2em 0;
        }
        /* Syntax Highlighting using Design System v2 semantic tokens (>= 6:1 on --navy) */
        .tiptap pre .hljs-keyword,
        .tiptap pre .hljs-selector-tag,
        .tiptap pre .hljs-name {
          color: color-mix(in srgb, var(--hue-violet-fg) 35%, var(--gray-200));
        }
        .tiptap pre .hljs-string,
        .tiptap pre .hljs-template-string,
        .tiptap pre .hljs-template-variable {
          color: color-mix(in srgb, var(--color-success) 55%, var(--gray-200));
        }
        .tiptap pre .hljs-number,
        .tiptap pre .hljs-literal,
        .tiptap pre .hljs-symbol {
          color: color-mix(in srgb, var(--color-warning) 60%, var(--gray-200));
        }
        .tiptap pre .hljs-comment {
          color: var(--gray-400);
          font-style: italic;
        }
        .tiptap pre .hljs-title,
        .tiptap pre .hljs-function,
        .tiptap pre .hljs-title.function_,
        .tiptap pre .hljs-operator,
        .tiptap pre .hljs-punctuation {
          color: var(--link-inverse);
        }
        .tiptap pre .hljs-variable,
        .tiptap pre .hljs-params {
          color: var(--gray-200);
        }
        .tiptap pre .hljs-attr,
        .tiptap pre .hljs-attribute,
        .tiptap pre .hljs-tag,
        .tiptap pre .hljs-property {
          color: color-mix(in srgb, var(--hue-pink-fg) 35%, var(--gray-200));
        }
        .tiptap pre .hljs-built_in,
        .tiptap pre .hljs-type,
        .tiptap pre .hljs-meta {
          color: color-mix(in srgb, var(--color-warning) 75%, var(--gray-200));
        }
      `}</style>
      <Dialog
        open={linkDialogOpen}
        onOpenChange={(open) => {
          setLinkDialogOpen(open);
          if (!open) setLinkError('');
        }}
      >
        <DialogContent>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              applyLink();
            }}
          >
            <DialogHeader>
              <DialogTitle>เพิ่มหรือแก้ไขลิงก์</DialogTitle>
              <DialogDescription>
                ระบุ URL ที่ขึ้นต้นด้วย https://, http://, mailto: หรือเส้นทางภายใน (/) เว้นว่างแล้วบันทึกเพื่อนำลิงก์ออก
              </DialogDescription>
            </DialogHeader>
            <div className="my-6">
              <Field data-invalid={Boolean(linkError) || undefined}>
                <Input
                  value={linkUrl}
                  onChange={(event) => {
                    setLinkUrl(event.target.value);
                    if (linkError) setLinkError('');
                  }}
                  placeholder="https://example.com หรือ /courses/nextjs"
                  aria-label="URL ปลายทาง"
                  aria-invalid={Boolean(linkError)}
                  aria-describedby={linkError ? 'editor-link-error' : undefined}
                  autoFocus
                />
                {linkError ? <FieldError id="editor-link-error">{linkError}</FieldError> : null}
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setLinkDialogOpen(false)}>
                ยกเลิก
              </Button>
              <Button type="submit">{linkUrl.trim() ? 'บันทึกลิงก์' : 'นำลิงก์ออก'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
