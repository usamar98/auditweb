"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Menu, Moon, Sun, X } from "lucide-react";
import { Brand } from "../brand";

const navigation = [
  ["Opportunities", "#opportunities"],
  ["How it works", "#workflow"],
  ["Design studio", "/design"],
  ["Pricing", "#pricing"],
] as const;

function ThemeSwitch() {
  function switchTheme() {
    const theme =
      document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("pitchaudit-theme", theme);
    } catch {}
  }
  return (
    <button
      type="button"
      className="launch-icon-button launch-theme"
      onClick={switchTheme}
      aria-label="Switch color theme"
      title="Switch color theme"
    >
      <Sun size={17} />
      <Moon size={17} />
    </button>
  );
}

export function HomeHeader() {
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    }
    function onPointer(e: PointerEvent) {
      if (!bar.current?.contains(e.target as Node)) setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);
  return (
    <header className="launch-header launch-frame" ref={bar}>
      <a className="launch-skip" href="#main-home">
        Skip to content
      </a>
      <Link href="/" aria-label="SiteToPitch home">
        <Brand />
      </Link>
      <nav id="launch-nav" aria-label="Main navigation" data-open={open}>
        {navigation.map(([label, url]) => (
          <Link key={url} href={url} onClick={() => setOpen(false)}>
            {label}
          </Link>
        ))}
        <Link className="launch-mobile-login" href="/login">
          Sign in
        </Link>
      </nav>
      <div className="launch-header-actions">
        <ThemeSwitch />
        <Link className="launch-login" href="/login">
          Sign in
        </Link>
        <Link
          className="launch-button launch-primary launch-nav-cta"
          href="/register"
        >
          Get started <ArrowUpRight size={14} />
        </Link>
        <button
          ref={toggle}
          className="launch-icon-button launch-menu"
          type="button"
          aria-label={open ? "Close navigation" : "Open navigation"}
          aria-expanded={open}
          aria-controls="launch-nav"
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  );
}

const footerLinks = [
  {
    label: "Product",
    links: [
      ["Opportunity directory", "#opportunities"],
      ["How to write a redesign proposal", "/how-it-works"],
      ["Agency workspace features", "/features"],
      ["Design studio", "/design"],
      ["Pricing", "/pricing"],
    ],
  },
  {
    label: "Free tools",
    links: [
      ["Website audit", "/tools/website-audit"],
      ["Landing page grader", "/tools/landing-page-grader"],
      ["Redesign checker", "/tools/website-redesign-checker"],
      ["ROI calculator", "/tools/website-roi-calculator"],
    ],
  },
  {
    label: "Resources",
    links: [
      ["Sample reports", "/examples"],
      ["For web designers", "/use-cases/client-acquisition-for-web-designers"],
      ["For SEO agencies", "/use-cases/sales-proposals-for-seo-agencies"],
      ["Contact", "/contact"],
    ],
  },
  {
    label: "Account",
    links: [
      ["Create workspace", "/register"],
      ["Sign in", "/login"],
      ["Privacy policy", "/privacy"],
      ["Terms", "/terms"],
      ["Refund policy", "/refund-policy"],
    ],
  },
];
export function HomeFooter({ privacy }: { privacy: ReactNode }) {
  return (
    <footer className="launch-footer">
      <div className="launch-frame">
        <div className="launch-footer-grid">
          <div>
            <Link href="/" aria-label="SiteToPitch home">
              <Brand />
            </Link>
            <p>
              Website audits and redesign proposals for independent agencies.
            </p>
          </div>
          {footerLinks.map((group) => (
            <div key={group.label}>
              <h2>{group.label}</h2>
              {group.links.map(([label, url]) => (
                <Link key={url} href={url}>
                  {label}
                </Link>
              ))}
            </div>
          ))}
        </div>
        <div className="launch-colophon">
          <span>© {new Date().getFullYear()} SiteToPitch</span>
          {privacy}
        </div>
      </div>
    </footer>
  );
}
