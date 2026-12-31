import Link from "next/link";

const PAGES = [
  { href: "/", label: "Desk" },
  { href: "/asana", label: "Asana" },
];

export function Nav({ current }: { current: string }) {
  return (
    <nav className="nav" aria-label="Sections">
      {PAGES.map((p) => (
        <Link key={p.href} href={p.href} aria-current={p.href === current ? "page" : undefined}>{p.label}</Link>
      ))}
    </nav>
  );
}
