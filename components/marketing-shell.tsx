"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, Menu, X, SunMoon } from "lucide-react";
import { Brand } from "./brand";
import { toolsList } from "@/lib/marketing";
export function Header() {
  const [mobile, setMobile] = useState(false);
  const [open, setOpen] = useState("");
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen("");
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen("");
        setMobile(false);
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", key);
    };
  }, []);
  return (
    <header className="site-header" ref={ref}>
      <div className="frame nav-inner">
        <Link href="/" aria-label="SiteToPitch home">
          <Brand />
        </Link>
        <button
          className="mobile-menu"
          aria-label="Toggle navigation"
          aria-expanded={mobile}
          onClick={() => setMobile(!mobile)}
        >
          {mobile ? <X /> : <Menu />}
        </button>
        <nav
          aria-label="Main navigation"
          className={mobile ? "main-nav visible" : "main-nav"}
        >
          <div className="nav-pop">
            <button
              aria-expanded={open === "product"}
              onClick={() => setOpen(open === "product" ? "" : "product")}
            >
              Product <ChevronDown size={13} />
            </button>
            {open === "product" && (
              <div className="nav-menu">
                <Link href="/how-it-works">How it works</Link>
                <Link href="/features">Features</Link>
                <Link href="/examples">Sample reports</Link>
                <Link
                  href="/#opportunities"
                  onClick={() => {
                    setOpen("");
                    setMobile(false);
                  }}
                >
                  Opportunity explorer
                </Link>
              </div>
            )}
          </div>
          <Link href="/design">Design studio</Link>
          <Link href="/pricing">Pricing</Link>
          <div className="nav-pop">
            <button
              aria-expanded={open === "tools"}
              onClick={() => setOpen(open === "tools" ? "" : "tools")}
            >
              Free tools <ChevronDown size={13} />
            </button>
            {open === "tools" && (
              <div className="nav-menu">
                {toolsList.map((t) => (
                  <Link key={t.slug} href={"/tools/" + t.slug}>
                    {t.short}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </nav>
        <div className="nav-actions">
          <Link href="/login" className="login-link">
            Log in
          </Link>
          <Link href="/register" className="pa-btn pa-btn-primary nav-cta">
            Get started <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  );
}
export function Footer({ privacy }: { privacy?: React.ReactNode }) {
  function toggle() {
    const next =
      document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("pitchaudit-theme", next);
    } catch {}
  }
  return (
    <footer className="site-footer">
      <div className="frame footer-inner">
        <div>
          <Link href="/">
            <Brand />
          </Link>
          <p>Website audits and redesign proposals for agencies.</p>
        </div>
        <div>
          <b>Product</b>
          <Link href="/design">Design studio</Link>
          <Link href="/features">Features</Link>
          <Link href="/how-it-works">How it works</Link>
          <Link href="/pricing">Pricing</Link>
        </div>
        <div>
          <b>Resources</b>
          <Link href="/examples">Sample reports</Link>
          <Link href="/tools">Free tools</Link>
          <Link href="/contact">Contact</Link>
        </div>
        <div>
          <b>Legal</b>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/refund-policy">Refund policy</Link>
        </div>
      </div>
      <div className="frame footer-end">
        <span>© {new Date().getFullYear()} SiteToPitch</span>
        {privacy}
        <button onClick={toggle} aria-label="Switch color theme">
          <SunMoon size={16} />
          Switch theme
        </button>
      </div>
    </footer>
  );
}
