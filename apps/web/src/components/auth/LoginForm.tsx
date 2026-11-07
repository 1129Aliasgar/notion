'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { ArrowRight, Loader2, Sparkles, Users2, History, ShieldCheck } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';

const DEMO_ACCOUNTS = [
  { name: 'Alex Chen', email: 'alex@notion.dev', color: '#6366f1', role: 'Workspace owner' },
  { name: 'Priya Sharma', email: 'priya@notion.dev', color: '#0ea5e9', role: 'Editor' },
  { name: 'Marcus Reed', email: 'marcus@notion.dev', color: '#10b981', role: 'Commenter' },
];

const FEATURES = [
  { icon: Users2, title: 'Live multiplayer editing', text: 'Yjs CRDTs merge concurrent keystrokes with zero conflicts.' },
  { icon: Sparkles, title: 'Presence that feels alive', text: 'Coloured carets, avatars and typing indicators in real time.' },
  { icon: History, title: 'Never lose a change', text: '30-second snapshots, named versions and visual diffs.' },
  { icon: ShieldCheck, title: 'Granular permissions', text: 'View, comment or edit access enforced over HTTP and WebSocket.' },
];

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState('alex@notion.dev');
  const [password, setPassword] = useState('password123');
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (loginEmail: string, loginPassword: string) => {
    setLoading(loginEmail);
    setError(null);

    try {
      const result = await signIn('credentials', {
        email: loginEmail,
        password: loginPassword,
        redirect: false,
      });

      if (!result?.ok) {
        setError('That email and password combination did not work.');
        return;
      }

      router.push('/workspaces');
      router.refresh();
    } catch {
      setError('Could not reach the authentication service. Please try again.');
    } finally {
      setLoading(null);
    }
  };

  return (
    <main className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <section className="relative hidden overflow-hidden bg-notion-950 px-12 py-14 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            background:
              'radial-gradient(600px circle at 15% 10%, rgba(99,102,241,0.28), transparent 45%), radial-gradient(500px circle at 85% 80%, rgba(14,165,233,0.18), transparent 50%)',
          }}
        />
        <div className="relative">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-[17px] font-black text-notion-950">
              N
            </span>
            <span className="text-[17px] font-semibold tracking-tight">Notion</span>
          </Link>

          <h1 className="mt-16 max-w-md text-[42px] font-bold leading-[1.1] tracking-[-0.03em]">
            Write together.
            <br />
            <span className="text-notion-400">Never merge a conflict.</span>
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-6 text-notion-300">
            A real-time collaborative workspace built on Yjs CRDTs, y-websocket,
            PostgreSQL and Redis. Every keystroke, cursor and comment stays in sync.
          </p>

          <div className="mt-10 grid max-w-lg gap-3">
            {FEATURES.map((feature) => (
              <div
                key={feature.title}
                className="flex items-start gap-3 rounded-lg border border-white/10 bg-white/[0.035] px-4 py-3 backdrop-blur-sm"
              >
                <feature.icon className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300" />
                <div>
                  <p className="text-[13px] font-semibold text-white">{feature.title}</p>
                  <p className="text-[12px] leading-5 text-notion-400">{feature.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-[11px] text-notion-500">
          Next.js · Yjs · y-websocket · Prisma · PostgreSQL · Redis
        </p>
      </section>

      {/* Form panel */}
      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-[400px]">
          <div className="mb-8 lg:hidden">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-notion-900 text-lg font-black text-white dark:bg-white dark:text-notion-950">
              N
            </span>
          </div>

          <h2 className="text-[26px] font-bold tracking-[-0.02em] text-notion-900 dark:text-notion-50">
            Log in to Notion
          </h2>
          <p className="mt-1.5 text-[13px] text-notion-500 dark:text-notion-400">
            Continue with a demo account or use your own credentials.
          </p>

          <div className="mt-7 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-notion-400">
              One-click demo accounts
            </p>
            {DEMO_ACCOUNTS.map((account) => (
              <button
                key={account.email}
                type="button"
                onClick={() => handleLogin(account.email, 'password123')}
                disabled={loading !== null}
                className="group flex w-full items-center gap-3 rounded-lg border border-notion-200 bg-white px-3 py-2.5 text-left transition-all hover:border-notion-300 hover:bg-notion-50 disabled:opacity-60 dark:border-notion-800 dark:bg-notion-850 dark:hover:border-notion-700 dark:hover:bg-notion-800"
              >
                <Avatar name={account.name} color={account.color} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-notion-800 dark:text-notion-100">
                    {account.name}
                  </p>
                  <p className="text-[11px] text-notion-500 dark:text-notion-400">
                    {account.email} · {account.role}
                  </p>
                </div>
                {loading === account.email ? (
                  <Loader2 className="h-4 w-4 animate-spin text-notion-400" />
                ) : (
                  <ArrowRight className="h-4 w-4 text-notion-300 transition-transform group-hover:translate-x-0.5 dark:text-notion-600" />
                )}
              </button>
            ))}
          </div>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-notion-200 dark:border-notion-800" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-notion-50 px-3 text-[11px] font-medium uppercase tracking-wider text-notion-400 dark:bg-notion-950">
                or continue with email
              </span>
            </div>
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleLogin(email, password);
            }}
            className="space-y-3"
          >
            <div>
              <label className="mb-1 block text-[12px] font-medium text-notion-600 dark:text-notion-300">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                className="w-full rounded-lg border border-notion-200 bg-white px-3 py-2 text-[13px] text-notion-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:border-notion-800 dark:bg-notion-850 dark:text-notion-50 dark:focus:ring-indigo-950"
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-notion-600 dark:text-notion-300">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                className="w-full rounded-lg border border-notion-200 bg-white px-3 py-2 text-[13px] text-notion-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:border-notion-800 dark:bg-notion-850 dark:text-notion-50 dark:focus:ring-indigo-950"
                placeholder="••••••••"
              />
            </div>

            {error && (
              <p className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading !== null}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-notion-900 py-2.5 text-[13px] font-semibold text-white transition hover:bg-notion-800 disabled:opacity-60 dark:bg-white dark:text-notion-950 dark:hover:bg-notion-100"
            >
              {loading === 'form' && <Loader2 className="h-4 w-4 animate-spin" />}
              Log in
            </button>
          </form>

          <p className="mt-6 text-center text-[12px] text-notion-500 dark:text-notion-400">
            New here?{' '}
            <Link href="/register" className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400">
              Create an account
            </Link>
          </p>
          <p className="mt-2 text-center text-[11px] text-notion-400 dark:text-notion-500">
            Demo password: <span className="font-mono">password123</span>
          </p>
        </div>
      </section>
    </main>
  );
}
