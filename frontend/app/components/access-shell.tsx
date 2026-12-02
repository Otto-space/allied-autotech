import Link from "next/link";
import { ChevronRight, KeyRound, Mail } from "lucide-react";
import type { ReactNode } from "react";
import { Brand } from "./brand";
import "./access-shell.css";

const contexts = {
  mfa: {
    label: "Verify sign in",
    anchor: "verify-sign-in",
    skip: "Skip to sign-in verification",
  },
  verify: {
    label: "Verify email",
    anchor: "verify-email",
    skip: "Skip to email verification",
  },
  login: { label: "Sign in", anchor: "sign-in", skip: "Skip to sign in" },
  register: {
    label: "Create account",
    anchor: "create-account",
    skip: "Skip to create account",
  },
  forgot: {
    label: "Forgot password",
    anchor: "recover-account",
    skip: "Skip to password recovery",
  },
  reset: {
    label: "Reset password",
    anchor: "reset-password",
    skip: "Skip to reset password",
  },
  invitation: {
    label: "Team invitation",
    anchor: "accept-invitation",
    skip: "Skip to team invitation",
  },
} as const;

export function AccessShell({
  children,
  mode = "login",
  showRegistrationPanel = true,
}: {
  children: ReactNode;
  mode?: keyof typeof contexts;
  showRegistrationPanel?: boolean;
}) {
  const { label, anchor, skip } = contexts[mode];
  return (
    <main
      id="main"
      className={`login-page access-experience${mode === "register" && showRegistrationPanel ? " register-page" : ""}`}
      data-access-mode={mode}
    >
      <a className="login-skip" href={`#${anchor}`}>
        {skip}
      </a>
      <div className="login-masthead">
        <Link className="login-brand" href="/" aria-label="Allied AutoTech home">
          <Brand />
        </Link>
        <span className="access-header-label">Account services</span>
      </div>
      <div className="login-layout">
        <aside
          className={`access-visual${mode === "login" ? " login-photo" : ""}${mode === "register" && showRegistrationPanel ? " login-editorial" : ""}`}
          aria-hidden="true"
        >
          <div className="access-visual-image" />
          <div className="access-visual-copy">
            <span>Allied AutoTech</span>
            <p>Expert care. Connected experience.</p>
          </div>
        </aside>
        <section className="login-content" aria-label={label}>
          <nav className="login-breadcrumb" aria-label="Breadcrumb">
            <ol>
              <li>
                <Link href="/">Home</Link>
              </li>
              <li>
                <ChevronRight size={14} aria-hidden="true" />
                <span aria-current="page">{label}</span>
              </li>
            </ol>
          </nav>
          <div id={anchor} className="login-form-area" tabIndex={-1}>
            {(mode === "verify" || mode === "mfa") && (
              <div className="login-card-icon" aria-hidden="true">
                {mode === "verify" ? <Mail size={26} /> : <KeyRound size={26} />}
              </div>
            )}
            {children}
          </div>
        </section>
      </div>
      <footer className="login-footer">
        <span>© {new Date().getFullYear()} Allied AutoTech. All rights reserved.</span>
        <nav aria-label="Account footer links">
          <Link href="/privacy">Privacy Policy</Link>
          <Link href="/terms-of-use">Terms of Use</Link>
          <Link href="/terms-and-conditions">Terms &amp; Conditions</Link>
          <Link href="/help">Help Centre</Link>
        </nav>
      </footer>
    </main>
  );
}
