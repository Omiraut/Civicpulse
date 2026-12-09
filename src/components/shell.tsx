'use client';

import Link from 'next/link';
import { usePilot } from './pilot-context';
import { usePathname } from 'next/navigation';
import { Activity, ArrowUpRight, ClipboardList, FilePlus2, LayoutDashboard, MapPin, ShieldCheck } from 'lucide-react';

const links = [
  { href: '/', label: 'Overview', icon: LayoutDashboard },
  { href: '/report', label: 'Report an issue', icon: FilePlus2 },
  { href: '/track', label: 'Track a case', icon: ClipboardList },
  { href: '/authority', label: 'Authority desk', icon: ShieldCheck },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { district } = usePilot();
  return <>
    <a className="skip" href="#main">Skip to content</a>
    <aside className="sidebar">
      <Link href="/" className="brand">
        <span className="brand-icon"><Activity size={23} strokeWidth={2.3} /></span>
        <span>Civic Pulse <small>CITIZEN SERVICES</small></span>
      </Link>
      <nav className="nav" aria-label="Main navigation">
        <p className="nav-caption">WORKSPACE</p>
        {links.map(({ href, label, icon: Icon }) =>
          <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined}>
            <Icon size={18} strokeWidth={1.8} /> <span>{label}</span>
          </Link>)}
      </nav>
      <div className="sidebar-end">
        <p><span className="pilot-dot" /> Demo pilot</p>
        <span>Fictional data for {district}</span>
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <span className="top-page">{links.find(({ href }) => href === pathname)?.label ?? 'Civic Pulse'}</span>
        <span className="top-location"><MapPin size={15} /> {district}</span>
      </header>
      <main id="main" className="content" tabIndex={-1}>{children}</main>
      <footer className="footer">
        <span>© Civic Pulse · Demo pilot · <Link href="/staff">Staff sign-in</Link></span>
        <a href="tel:112">Emergency assistance · 112 <ArrowUpRight size={13} /></a>
      </footer>
    </div>
  </>;
}
