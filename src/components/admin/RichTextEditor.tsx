'use client';

import { useEditor, useEditorState, EditorContent, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { createLowlight } from 'lowlight';
import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import { TextSelection } from '@tiptap/pm/state';
import './rich-text-editor.css';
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
import { useCallback, useEffect, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldError } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';

const lowlight = createLowlight({
  bash,
  css,
  html: xml,
  javascript,
  json,
  python,
  sql,
  tsx: typescript,
  typescript,
  xml,
});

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
  const keyboardHintId = useId();
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState('');

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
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
        'aria-describedby': keyboardHintId,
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

      <p
        id={keyboardHintId}
        className="border-t border-border bg-muted px-4 py-2 text-xs text-muted-foreground"
      >
        ในบล็อกโค้ด: กด Tab เพื่อย่อหน้า, Shift+Tab เพื่อลดย่อหน้า และกด Esc หรือปุ่ม &ldquo;ออก&rdquo; เพื่อออกจากบล็อกโค้ด
      </p>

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
