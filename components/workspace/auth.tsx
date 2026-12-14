"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
} from "lucide-react";
import { PitchMachine } from "@/components/home/pitch-machine";
import { Brand } from "@/components/brand";
import { readAttribution } from "@/lib/attribution";
import { authClient } from "./client";
import {
  offerPath,
  rememberOffer,
  type PurchaseIntent,
} from "./offer-selection";
import { Field, Submit, useTask } from "./ui";

const pages = {
  login: ["Welcome back", "Sign in to your SiteToPitch workspace.", "Sign in"],
  register: [
    "Create your workspace",
    "Start with a free website audit and find your first opportunity.",
    "Create free account",
  ],
  forgot: [
    "Reset your password",
    "Enter your email and we’ll send a password reset link.",
    "Send reset link",
  ],
  reset: [
    "Choose a new password",
    "Use a strong password for your SiteToPitch account.",
    "Save new password",
  ],
} as const;

export function AuthPage({
  mode,
  callbackError = false,
  intent = null,
}: {
  mode: keyof typeof pages;
  callbackError?: boolean;
  intent?: PurchaseIntent | null;
}) {
  const [visible, setVisible] = useState(false);
  const router = useRouter();
  const { register, handleSubmit } = useForm<{
    email?: string;
    password?: string;
    confirm?: string;
  }>();
  const task = useTask();
  const [title, description, cta] = pages[mode];
  const isAuth = mode === "login" || mode === "register";
  function returnUrl(next: string) {
    const url = new URL("/auth/callback", location.origin);
    url.searchParams.set("next", next);
    if (intent && isAuth) url.searchParams.set("offer", intent);
    return url.href;
  }
  return (
    <main className="wk-auth wk-entry">
      <header>
        <Link href="/" aria-label="SiteToPitch homepage">
          <Brand />
        </Link>
        <Link className="wk-back" href="/">
          <ArrowLeft size={15} />
          Back to site
        </Link>
      </header>
      <section className="wk-auth-card">
        <h1>{title}</h1>
        <p>
          {isAuth && intent
            ? "Review your offer in billing after signing in. You choose whether to complete checkout."
            : description}
        </p>
        {callbackError && (
          <p className="wk-alert error" role="alert">
            The sign-in link has expired or could not be verified. Request a new
            link.
          </p>
        )}
        {isAuth && (
          <>
            <button
              type="button"
              className="wk-google"
              disabled={task.busy}
              onClick={() =>
                task.run(async () => {
                  rememberOffer(intent);
                  const { error } = await authClient().auth.signInWithOAuth({
                    provider: "google",
                    options: { redirectTo: returnUrl("/dashboard") },
                  });
                  if (error) throw error;
                })
              }
            >
              <Image
                src="/google-g.png"
                alt=""
                width={20}
                height={20}
                unoptimized
              />
              Continue with Google
            </button>
            <div className="wk-divider">or use email</div>
          </>
        )}
        <form
          className="wk-form"
          onSubmit={handleSubmit((fields) => {
            return task.run(async () => {
              const email = fields.email?.trim() || "",
                password = fields.password || "";
              if (mode !== "reset" && !z.email().safeParse(email).success)
                throw new Error("Enter a valid email address.");
              const client = authClient();
              if (mode === "register") {
                rememberOffer(intent);
                const { data, error } = await client.auth.signUp({
                  email,
                  password,
                  options: {
                    emailRedirectTo: returnUrl("/onboarding"),
                    data: {
                      attribution: readAttribution(),
                      ...(intent ? { purchase_intent: intent } : {}),
                    },
                  },
                });
                if (error) throw error;
                if (data.session)
                  router.replace(offerPath("/onboarding", intent));
                else
                  return "Check your inbox to confirm your email and open your workspace.";
              }
              if (mode === "login") {
                if (intent) rememberOffer(intent);
                const { error } = await client.auth.signInWithPassword({
                  email,
                  password,
                });
                if (error) throw error;
                router.replace(
                  intent ? offerPath("/onboarding", intent) : "/dashboard",
                );
                router.refresh();
              }
              if (mode === "forgot") {
                const { error } = await client.auth.resetPasswordForEmail(
                  email,
                  { redirectTo: returnUrl("/reset-password") },
                );
                if (error) throw error;
                return "If an account exists for this email, a reset link is on its way.";
              }
              if (mode === "reset") {
                if (password !== fields.confirm)
                  throw new Error("Your passwords must match.");
                const { error } = await client.auth.updateUser({ password });
                if (error) throw error;
                router.replace("/dashboard");
                router.refresh();
              }
            });
          })}
        >
          {mode !== "reset" && (
            <Field label="Email address">
              <span className="wk-entry-input">
                <Mail size={18} aria-hidden="true" />
                <input
                  required
                  type="email"
                  autoComplete="email"
                  {...register("email")}
                  placeholder="you@agency.com"
                />
              </span>
            </Field>
          )}
          {mode !== "forgot" && (
            <Field label={mode === "reset" ? "New password" : "Password"}>
              <span className="wk-password wk-entry-input">
                <LockKeyhole size={18} aria-hidden="true" />
                <input
                  placeholder={
                    mode === "login"
                      ? "Enter your password"
                      : "At least 8 characters"
                  }
                  required
                  minLength={mode === "login" ? 1 : 8}
                  {...register("password")}
                  aria-label={mode === "reset" ? "New password" : "Password"}
                  type={visible ? "text" : "password"}
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                />
                <button
                  type="button"
                  onClick={() => setVisible((v) => !v)}
                  aria-label={visible ? "Hide password" : "Show password"}
                >
                  {visible ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
            </Field>
          )}
          {mode === "reset" && (
            <Field label="Confirm password">
              <span className="wk-entry-input">
                <LockKeyhole size={18} aria-hidden="true" />
                <input
                  placeholder="Repeat your password"
                  required
                  type="password"
                  {...register("confirm")}
                  autoComplete="new-password"
                />
              </span>
            </Field>
          )}
          {mode === "login" && (
            <Link href="/forgot-password" className="wk-auth-link">
              Forgot password?
            </Link>
          )}
          {mode === "register" && (
            <label className="wk-check">
              <input type="checkbox" required />{" "}
              <span>
                I agree to the <Link href="/terms">terms</Link> and{" "}
                <Link href="/privacy">privacy policy</Link>.
              </span>
            </label>
          )}
          {task.feedback}
          <Submit busy={task.busy}>
            {cta}
            <ArrowRight size={16} />
          </Submit>
        </form>
        <div className="wk-auth-footer">
          {mode === "login" ? (
            <>
              New to SiteToPitch?{" "}
              <Link href={offerPath("/register", intent)}>
                Create an account
              </Link>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <Link href={offerPath("/login", intent)}>Sign in</Link>
            </>
          )}
        </div>
      </section>
      <aside className="wk-entry-art" aria-hidden="true">
        <PitchMachine />
        <h2>
          From first look to <em>first pitch.</em>
        </h2>
        <p>
          Find a lead, show what you’d change and share a proposal in one link.
        </p>
      </aside>
    </main>
  );
}
