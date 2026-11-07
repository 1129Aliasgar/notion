'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { ArrowLeft, Loader2 } from 'lucide-react';

export function RegisterForm() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);

    const response = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      setError(data.error || 'Could not create your account');
      setLoading(false);
      return;
    }

    const result = await signIn('credentials', {
      email,
      password,
      redirect: false,
    });

    if (!result?.ok) {
      setError('Account created, but sign-in failed. Try logging in manually.');
      setLoading(false);
      return;
    }

    router.push('/workspaces');
    router.refresh();
  };

  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-12">
      <div className="w-full max-w-[400px]">
        <Link
          href="/login"
          className="mb-8 inline-flex items-center gap-1.5 text-[12px] font-medium text-notion-500 transition hover:text-notion-800 dark:text-notion-400 dark:hover:text-notion-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to login
        </Link>

        <div className="mb-7 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-notion-900 text-lg font-black text-white dark:bg-white dark:text-notion-950">
            N
          </span>
          <div>
            <h1 className="text-[22px] font-bold tracking-[-0.02em] text-notion-900 dark:text-notion-50">
              Create your workspace
            </h1>
            <p className="text-[12px] text-notion-500 dark:text-notion-400">
              Start collaborating in under a minute.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-[12px] font-medium text-notion-600 dark:text-notion-300">
              Full name
            </label>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              minLength={2}
              placeholder="Ada Lovelace"
              className="w-full rounded-lg border border-notion-200 bg-white px-3 py-2 text-[13px] outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:border-notion-800 dark:bg-notion-850 dark:text-notion-50 dark:focus:ring-indigo-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-medium text-notion-600 dark:text-notion-300">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              placeholder="you@example.com"
              className="w-full rounded-lg border border-notion-200 bg-white px-3 py-2 text-[13px] outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:border-notion-800 dark:bg-notion-850 dark:text-notion-50 dark:focus:ring-indigo-950"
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
              minLength={8}
              placeholder="At least 8 characters"
              className="w-full rounded-lg border border-notion-200 bg-white px-3 py-2 text-[13px] outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:border-notion-800 dark:bg-notion-850 dark:text-notion-50 dark:focus:ring-indigo-950"
            />
          </div>

          {error && (
            <p className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-notion-900 py-2.5 text-[13px] font-semibold text-white transition hover:bg-notion-800 disabled:opacity-60 dark:bg-white dark:text-notion-950 dark:hover:bg-notion-100"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Create account
          </button>
        </form>
      </div>
    </main>
  );
}
