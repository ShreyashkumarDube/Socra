import Link from "next/link";

type Page = "home" | "tutor" | "dashboard";

const navLink = "rounded-md px-2 py-1 text-sm font-semibold text-emerald-900 underline decoration-emerald-300 underline-offset-4 hover:decoration-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";

export default function SiteHeader({ page }: { page: Page }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 py-6">
      <Link href="/" className="rounded-sm text-xl font-bold tracking-tight text-emerald-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">Socra</Link>
      <nav aria-label="Main" className="flex flex-wrap items-center gap-2">
        {page !== "home" && <Link href="/" className={navLink}>New topic</Link>}
        <Link href="/dashboard" aria-current={page === "dashboard" ? "page" : undefined} className={navLink}>Dashboard</Link>
      </nav>
    </header>
  );
}
