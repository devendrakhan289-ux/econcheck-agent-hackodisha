import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "EconCheck Agent — the tutor that diagnoses why you got it wrong",
  description:
    "An LLM tutor agent for Econometrics Chapter 1: it diagnoses the exact misconception behind a wrong answer, remembers per-concept mastery, generates adaptive questions, and gives teachers a misconception heatmap.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <div className="mx-auto max-w-[1240px] px-5 pb-10 pt-5">
          <header className="mb-3 flex flex-wrap items-start justify-between gap-4">
            <div>
              <Link href="/" className="text-[30px] font-bold tracking-tight">
                EconCheck Agent
              </Link>
              <p className="mt-1 max-w-[720px] text-base text-slate-600">
                It doesn’t tell you your score. It tells you <em>which idea</em> you got
                wrong — and teaches that idea next.
              </p>
            </div>
            <nav className="flex items-center gap-1.5 text-sm font-medium">
              <Link href="/" className="rounded-lg px-3 py-1.5 text-slate-700 hover:bg-white hover:text-indigo-700">
                Practice
              </Link>
              <Link href="/teacher" className="rounded-lg px-3 py-1.5 text-slate-700 hover:bg-white hover:text-indigo-700">
                Teacher
              </Link>
              <Link href="/claim" className="rounded-lg px-3 py-1.5 text-slate-700 hover:bg-white hover:text-indigo-700">
                Voice Claim (Gnani PS2)
              </Link>
              <Link
                href="/settings"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
              >
                Settings (BYOK)
              </Link>
            </nav>
          </header>
          {children}
          <footer className="mt-2 text-center text-[13px] text-slate-400">
            Built on the verified EconCheck Chapter 1 bank (Liu’s own course notes). LLM
            diagnoses are grounded only in those notes; when the LLM is unavailable the
            rule-based diagnosis is shown and labelled as such.
          </footer>
        </div>
      </body>
    </html>
  );
}
