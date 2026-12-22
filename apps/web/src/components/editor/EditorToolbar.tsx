'use client';

import React from 'react';
import type { Editor } from '@tiptap/react';
import {
  Bold,
  Code,
  Code2,
  Heading1,
  Heading2,
  Italic,
  List,
  ListOrdered,
  MessageSquarePlus,
  Quote,
  Redo2,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface EditorToolbarProps {
  editor: Editor | null;
  canEdit: boolean;
  canComment: boolean;
  onComment: () => void;
  onCommentMouseDown?: (event: React.MouseEvent) => void;
}

interface ToolButtonProps {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

function ToolButton({ label, active, disabled, onClick, children }: ToolButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        'flex h-7 w-7 items-center justify-center rounded-md text-notion-500 transition-colors hover:bg-notion-150 hover:text-notion-800 disabled:cursor-not-allowed disabled:opacity-35 dark:text-notion-400 dark:hover:bg-notion-800 dark:hover:text-notion-100',
        active && 'bg-notion-200 text-notion-900 dark:bg-notion-800 dark:text-notion-50'
      )}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <span className="mx-0.5 h-4 w-px bg-notion-200 dark:bg-notion-700" />;
}

export function EditorToolbar({
  editor,
  canEdit,
  canComment,
  onComment,
  onCommentMouseDown,
}: EditorToolbarProps) {
  if (!editor) return null;

  const chain = () => editor.chain().focus();

  return (
    <div className="flex flex-wrap items-center gap-0.5 rounded-lg border border-notion-200 bg-white/95 px-1.5 py-1 shadow-sm backdrop-blur dark:border-notion-700 dark:bg-notion-850/95">
      <ToolButton
        label="Undo"
        disabled={!canEdit || !editor.can().undo()}
        onClick={() => chain().undo().run()}
      >
        <Undo2 className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        label="Redo"
        disabled={!canEdit || !editor.can().redo()}
        onClick={() => chain().redo().run()}
      >
        <Redo2 className="h-3.5 w-3.5" />
      </ToolButton>

      <Divider />

      <ToolButton
        label="Heading 1"
        active={editor.isActive('heading', { level: 1 })}
        disabled={!canEdit}
        onClick={() => chain().toggleHeading({ level: 1 }).run()}
      >
        <Heading1 className="h-4 w-4" />
      </ToolButton>
      <ToolButton
        label="Heading 2"
        active={editor.isActive('heading', { level: 2 })}
        disabled={!canEdit}
        onClick={() => chain().toggleHeading({ level: 2 }).run()}
      >
        <Heading2 className="h-4 w-4" />
      </ToolButton>

      <Divider />

      <ToolButton
        label="Bold"
        active={editor.isActive('bold')}
        disabled={!canEdit}
        onClick={() => chain().toggleBold().run()}
      >
        <Bold className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        label="Italic"
        active={editor.isActive('italic')}
        disabled={!canEdit}
        onClick={() => chain().toggleItalic().run()}
      >
        <Italic className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        label="Underline"
        active={editor.isActive('underline')}
        disabled={!canEdit}
        onClick={() => chain().toggleUnderline().run()}
      >
        <UnderlineIcon className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        label="Strikethrough"
        active={editor.isActive('strike')}
        disabled={!canEdit}
        onClick={() => chain().toggleStrike().run()}
      >
        <Strikethrough className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        label="Inline code"
        active={editor.isActive('code')}
        disabled={!canEdit}
        onClick={() => chain().toggleCode().run()}
      >
        <Code className="h-3.5 w-3.5" />
      </ToolButton>

      <Divider />

      <ToolButton
        label="Bulleted list"
        active={editor.isActive('bulletList')}
        disabled={!canEdit}
        onClick={() => chain().toggleBulletList().run()}
      >
        <List className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        label="Numbered list"
        active={editor.isActive('orderedList')}
        disabled={!canEdit}
        onClick={() => chain().toggleOrderedList().run()}
      >
        <ListOrdered className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        label="Quote"
        active={editor.isActive('blockquote')}
        disabled={!canEdit}
        onClick={() => chain().toggleBlockquote().run()}
      >
        <Quote className="h-3.5 w-3.5" />
      </ToolButton>
      <ToolButton
        label="Code block"
        active={editor.isActive('codeBlock')}
        disabled={!canEdit}
        onClick={() => chain().toggleCodeBlock().run()}
      >
        <Code2 className="h-3.5 w-3.5" />
      </ToolButton>

      <Divider />

      <button
        type="button"
        id="btn-add-comment"
        title="Comment on selection"
        disabled={!canComment || editor.state.selection.empty}
        onMouseDown={onCommentMouseDown}
        onClick={onComment}
        className="flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-notion-500 transition-colors hover:bg-amber-100 hover:text-amber-800 disabled:cursor-not-allowed disabled:opacity-35 dark:text-notion-400 dark:hover:bg-amber-950/50 dark:hover:text-amber-300"
      >
        <MessageSquarePlus className="h-3.5 w-3.5" />
        Comment
      </button>
    </div>
  );
}
