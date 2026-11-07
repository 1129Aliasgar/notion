'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  className,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/35 p-4 pt-[8vh] backdrop-blur-[2px] animate-fade-in dark:bg-black/55">
      <div
        className="absolute inset-0"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          'relative z-10 w-full max-w-lg overflow-hidden rounded-xl border border-notion-200 bg-white shadow-pop animate-scale-in dark:border-notion-800 dark:bg-notion-850',
          className
        )}
      >
        {(title || description) && (
          <div className="border-b border-notion-150 px-5 py-4 dark:border-notion-800">
            <div className="flex items-start justify-between gap-4">
              <div>
                {title && (
                  <h2 className="text-[15px] font-semibold text-notion-900 dark:text-notion-50">
                    {title}
                  </h2>
                )}
                {description && (
                  <p className="mt-1 text-[13px] leading-5 text-notion-500 dark:text-notion-400">
                    {description}
                  </p>
                )}
              </div>
              <button
                onClick={onClose}
                className="rounded-md p-1 text-notion-400 transition-colors hover:bg-notion-100 hover:text-notion-700 dark:hover:bg-notion-800 dark:hover:text-notion-200"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
        <div className="px-5 py-4">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-notion-150 bg-notion-50/60 px-5 py-3 dark:border-notion-800 dark:bg-notion-900/40">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
