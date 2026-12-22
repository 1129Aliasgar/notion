'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { PageAccess, PageRole } from '@notion/shared';
import { Check, Copy, Loader2, Mail, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Avatar } from '@/components/ui/Avatar';
import { roleLabel } from '@/lib/utils';

interface ShareUser {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
}

interface PermissionResponse {
  access: PageAccess;
  canManage: boolean;
  workspaceOwnerId: string;
  members: Array<{ userId: string; role: string; user: ShareUser }>;
  permissions: Array<{ userId: string; role: string; user: ShareUser }>;
}

interface ShareDialogProps {
  pageId: string;
  pageTitle: string;
  open: boolean;
  onClose: () => void;
}

const ROLES: PageRole[] = ['VIEW', 'COMMENT', 'EDIT'];

export function ShareDialog({ pageId, pageTitle, open, onClose }: ShareDialogProps) {
  const [data, setData] = useState<PermissionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<PageRole>('EDIT');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/pages/${pageId}/permissions`, { cache: 'no-store' });
      if (!response.ok) {
        setError('Could not load sharing settings');
        return;
      }
      setData((await response.json()) as PermissionResponse);
    } finally {
      setLoading(false);
    }
  }, [pageId]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const invite = async () => {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || saving) return;

    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/pages/${pageId}/permissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed, role }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || 'Could not share the page');
        return;
      }
      setEmail('');
      await load();
    } finally {
      setSaving(false);
    }
  };

  const updateRole = async (userId: string, nextRole: PageRole) => {
    setError(null);
    const response = await fetch(`/api/pages/${pageId}/permissions`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, role: nextRole }),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      setError(payload.error || 'Could not update access');
      return;
    }
    await load();
  };

  const removeAccess = async (userId: string) => {
    setError(null);
    const response = await fetch(`/api/pages/${pageId}/permissions?userId=${userId}`, {
      method: 'DELETE',
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      setError(payload.error || 'Could not remove access');
      return;
    }
    await load();
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard access was blocked by the browser');
    }
  };

  const rows = React.useMemo(() => {
    if (!data) return [];
    const explicit = new Map(data.permissions.map((entry) => [entry.userId, entry.role]));
    const members = new Map(data.members.map((entry) => [entry.userId, entry]));

    const ids = new Set<string>([data.workspaceOwnerId, ...members.keys(), ...explicit.keys()]);
    const list = Array.from(ids).map((userId) => {
      const member = members.get(userId);
      const permission = data.permissions.find((entry) => entry.userId === userId);
      const user = permission?.user ?? member?.user;
      const isOwner = userId === data.workspaceOwnerId;
      const isExplicit = explicit.has(userId);
      const effectiveRole: PageRole | 'OWNER' = isOwner
        ? 'OWNER'
        : (explicit.get(userId) as PageRole | undefined) ??
          (member ? 'EDIT' : ('VIEW' as PageRole));

      return {
        userId,
        user,
        isOwner,
        isExplicit,
        effectiveRole,
        isMember: Boolean(member),
      };
    });

    return list
      .filter((row) => row.user)
      .sort((a, b) => {
        if (a.isOwner) return -1;
        if (b.isOwner) return 1;
        return (a.user?.name ?? '').localeCompare(b.user?.name ?? '');
      });
  }, [data]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-accent dark:text-accent-dark" />
          Share “{pageTitle}”
        </span>
      }
      description="Workspace members can edit by default. Add an explicit permission to give someone outside the workspace access, or to restrict a member to view or comment."
      className="max-w-xl"
    >
      <div className="space-y-4">
        {data?.canManage ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-notion-200 bg-white px-2.5 dark:border-notion-700 dark:bg-notion-900">
              <Mail className="h-3.5 w-3.5 shrink-0 text-notion-400" />
              <input
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void invite();
                  }
                }}
                placeholder="teammate@example.com"
                type="email"
                aria-label="Invite email"
                className="min-w-0 flex-1 bg-transparent py-2 text-[13px] text-notion-800 outline-none placeholder:text-notion-400 dark:text-notion-100"
              />
            </div>
            <select
              value={role}
              onChange={(event) => setRole(event.target.value as PageRole)}
              aria-label="Invite role"
              className="rounded-md border border-notion-200 bg-white px-2 py-2 text-[12px] text-notion-700 outline-none dark:border-notion-700 dark:bg-notion-900 dark:text-notion-200"
            >
              {ROLES.map((option) => (
                <option key={option} value={option}>
                  {roleLabel(option)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void invite()}
              disabled={!email.trim() || saving}
              className="flex items-center justify-center gap-1.5 rounded-md bg-accent px-3 py-2 text-[12px] font-semibold text-white transition hover:bg-accent/90 disabled:opacity-40"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />}
              Share
            </button>
          </div>
        ) : data && !data.canManage ? (
          <p className="rounded-md border border-notion-200 bg-notion-50 px-3 py-2 text-[12px] leading-5 text-notion-600 dark:border-notion-700 dark:bg-notion-900 dark:text-notion-300">
            Your access: {data.access.role ? roleLabel(data.access.role) : 'View'}. Sharing is
            read-only because only page managers and workspace owners can change access.
          </p>
        ) : loading ? (
          <p className="text-[12px] text-notion-400">Loading sharing settings.</p>
        ) : null}

        <button
          type="button"
          onClick={() => void copyLink()}
          className="flex w-full items-center justify-between rounded-md border border-notion-200 px-2.5 py-2 text-[12px] text-notion-600 transition hover:bg-notion-50 dark:border-notion-700 dark:text-notion-300 dark:hover:bg-notion-800"
        >
          <span className="flex items-center gap-1.5">
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Link copied' : 'Copy page link'}
          </span>
          <span className="truncate pl-3 text-[10px] text-notion-400">Anyone with access</span>
        </button>

        {error && (
          <p className="rounded-md bg-rose-50 px-2.5 py-2 text-[12px] text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </p>
        )}

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-notion-400">
              People with access
            </p>
            {loading && <Loader2 className="h-3 w-3 animate-spin text-notion-400" />}
          </div>

          <div className="max-h-72 overflow-y-auto rounded-lg border border-notion-200 dark:border-notion-800">
            {rows.length === 0 && !loading ? (
              <p className="px-3 py-6 text-center text-[12px] text-notion-400">
                No one has access yet.
              </p>
            ) : (
              rows.map((row) => (
                <div
                  key={row.userId}
                  className="flex items-center gap-2.5 border-b border-notion-100 px-3 py-2.5 last:border-0 dark:border-notion-800"
                >
                  <Avatar
                    name={row.user!.name}
                    color={row.user!.avatarColor}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-medium text-notion-800 dark:text-notion-100">
                      {row.user!.name}
                      {row.isOwner && (
                        <span className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-[8px] font-bold uppercase tracking-wide text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                          Owner
                        </span>
                      )}
                    </p>
                    <p className="truncate text-[10px] text-notion-400">{row.user!.email}</p>
                  </div>

                  {row.isOwner ? (
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                      Full access
                    </span>
                  ) : data?.canManage ? (
                    <div className="flex items-center gap-1">
                      <select
                        value={row.effectiveRole}
                        aria-label={`Role for ${row.user!.name}`}
                        onChange={(event) =>
                          void updateRole(row.userId, event.target.value as PageRole)
                        }
                        className="rounded border border-notion-200 bg-white px-1.5 py-1 text-[10px] text-notion-600 outline-none dark:border-notion-700 dark:bg-notion-900 dark:text-notion-300"
                      >
                        {ROLES.map((option) => (
                          <option key={option} value={option}>
                            {roleLabel(option)}
                          </option>
                        ))}
                      </select>
                      {row.isExplicit && !row.isOwner && (
                        <button
                          type="button"
                          onClick={() => void removeAccess(row.userId)}
                          className="rounded p-1 text-notion-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                          title={row.isMember ? 'Reset to workspace default' : 'Remove access'}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="rounded bg-notion-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-notion-500 dark:bg-notion-800 dark:text-notion-400">
                      {roleLabel(row.effectiveRole as PageRole)}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
          <p className="mt-1.5 text-[10px] leading-4 text-notion-400">
            {data?.canManage
              ? 'You can manage access because you own this page or workspace.'
              : 'Only page managers and workspace owners can change access.'}
          </p>
        </div>
      </div>
    </Modal>
  );
}
