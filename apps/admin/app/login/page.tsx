'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import { Button, FormField, Input, useToast } from '@jobmarket/ui';
import { adminAuthRepo } from '@/lib/auth';
import { Logo } from '@/app/_components/logo';

function AdminLoginForm() {
  const router = useRouter();
  const toast = useToast();
  const params = useSearchParams();
  // Set by the middleware when a suspended admin is force-signed-out.
  const suspended = params.get('suspended') === '1';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await adminAuthRepo.login({ email: email.trim(), password });
      router.push('/');
      router.refresh();
    } catch {
      toast.show({
        variant: 'error',
        title: 'Identifiants invalides',
        description: 'Vérifiez votre adresse e-mail et votre mot de passe.',
      });
      setSubmitting(false);
    }
  }

  return (
    <main className="relative isolate min-h-dvh overflow-hidden bg-neutral-950 text-neutral-50">
      {/* Deep gradient ground — palette-aware (primary glow follows the active theme). */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background:
            'radial-gradient(1100px 600px at 50% -8%, rgb(var(--color-primary-500) / 0.22), transparent 60%),' +
            'radial-gradient(700px 480px at 90% 110%, rgb(var(--color-primary-400) / 0.10), transparent 65%),' +
            'linear-gradient(180deg, #07070A 0%, #0A0A0E 60%, #050508 100%)',
        }}
      />
      {/* Subtle grid overlay for texture */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 opacity-[0.06]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.6) 1px, transparent 1px)',
          backgroundSize: '64px 64px',
          maskImage: 'radial-gradient(ellipse at 50% 30%, black 40%, transparent 75%)',
          WebkitMaskImage: 'radial-gradient(ellipse at 50% 30%, black 40%, transparent 75%)',
        }}
      />

      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-stretch justify-between px-5 py-10 sm:py-14">
        {/* Brand */}
        <header className="flex flex-col items-center gap-3 text-center">
          <div className="flex items-center gap-2.5">
            <Logo className="h-9" />
            <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-primary-300">
              Admin
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium uppercase tracking-[0.08em] text-neutral-300">
            <span className="h-1.5 w-1.5 rounded-full bg-primary-500 shadow-[0_0_8px_rgb(var(--color-primary-500)/0.85)]" />
            Espace interne
          </span>
        </header>

        {/* Card */}
        <div className="my-10">
          <div
            className="relative rounded-2xl border border-white/10 bg-neutral-900/60 p-6 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.7)] backdrop-blur-xl sm:p-8"
            style={{
              backgroundImage:
                'linear-gradient(180deg, rgba(255,255,255,0.03) 0%, rgba(255,255,255,0) 60%)',
            }}
          >
            {/* hairline highlight */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
            />

            <div className="mb-6">
              <h1 className="text-balance text-2xl font-semibold tracking-tight text-white sm:text-[28px]">
                Connexion administrateur
              </h1>
              <p className="mt-1.5 text-sm text-neutral-400">
                Accès réservé aux administrateurs.
              </p>
            </div>

            {suspended ? (
              <div
                role="alert"
                className="mb-4 rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300"
              >
                Votre compte administrateur a été suspendu. Contactez votre super-administrateur.
              </div>
            ) : null}
            <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
              <FormField
                label={<span className="text-neutral-200">E-mail professionnel</span>}
                htmlFor="admin-email"
              >
                <Input
                  id="admin-email"
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="vous@jobmarket.app"
                  leftAddon={<Mail aria-hidden="true" />}
                  className="!bg-white/[0.04] !text-white placeholder:!text-neutral-500 !border-white/10 focus:!border-primary-400 focus:!ring-primary-500/30"
                />
              </FormField>

              <FormField
                label={<span className="text-neutral-200">Mot de passe</span>}
                htmlFor="admin-password"
              >
                <Input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  leftAddon={<Lock aria-hidden="true" />}
                  rightAddon={
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                      className="pointer-events-auto inline-flex h-6 w-6 items-center justify-center rounded-full text-neutral-400 hover:bg-white/5 hover:text-white"
                    >
                      {showPassword ? (
                        <EyeOff aria-hidden="true" className="h-3.5 w-3.5" />
                      ) : (
                        <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                      )}
                    </button>
                  }
                  className="!bg-white/[0.04] !text-white placeholder:!text-neutral-500 !border-white/10 focus:!border-primary-400 focus:!ring-primary-500/30"
                />
              </FormField>

              <Button type="submit" size="lg" block loading={submitting} className="mt-2">
                Se connecter
              </Button>
            </form>

            <div className="mt-6 flex items-start gap-2 rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2.5 text-[11px] leading-relaxed text-neutral-400">
              <ShieldCheck aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-400" />
              <span>
                Les accès administrateurs sont audités. Toute tentative de connexion est journalisée
                avec son IP et son user-agent.
              </span>
            </div>
          </div>
        </div>

        <footer className="text-center text-[11px] text-neutral-500">
          © 2026 GlobalEmploi
        </footer>
      </div>
    </main>
  );
}

export default function AdminLoginPage() {
  // useSearchParams must be read inside a Suspense boundary in Next 14.
  return (
    <Suspense
      fallback={
        <main className="relative isolate min-h-dvh overflow-hidden bg-neutral-950 text-neutral-50">
          <div className="mx-auto flex min-h-dvh w-full max-w-md items-center justify-center px-5">
            <div className="text-sm text-neutral-400">Chargement…</div>
          </div>
        </main>
      }
    >
      <AdminLoginForm />
    </Suspense>
  );
}
