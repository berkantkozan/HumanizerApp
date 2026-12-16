import { Download, Menu, X } from 'lucide-react';
import { useState } from 'react';
import type { NavSection } from '../shared/types';
import type { Translations } from '../lib/i18n';

interface HeaderProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  onOpenExport: () => void;
  hasExportableText: boolean;
  t: Translations;
}

export function Header({
  activeSection,
  onNavigate,
  onOpenExport,
  hasExportableText,
  t,
}: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: Array<{ id: NavSection; label: string }> = [
    { id: 'studio', label: t.nav.studio },
    { id: 'documents', label: t.nav.documents },
    { id: 'extension', label: t.nav.extension },
    { id: 'opensource', label: t.nav.opensource },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-[#E4E4DF] bg-[#F8F8F6]/95 backdrop-blur-sm dark:border-[#27272A] dark:bg-[#0D0D0F]/95">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6 lg:px-8">
        {/* Zone 1: Single-element brand wordmark */}
        <a
          href="#studio"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('studio');
          }}
          className="font-display text-2xl font-semibold tracking-tight text-[#18181B] whitespace-nowrap shrink-0 dark:text-[#F4F4F0]"
        >
          Kalem
        </a>

        {/* Zone 2: 4 concise single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary">
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1D4ED8] ${
                  isActive
                    ? 'text-[#18181B] dark:text-[#F4F4F0]'
                    : 'text-[#6B6B68] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F0]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[15px] h-[2px] bg-[#1D4ED8] dark:bg-[#3B82F6]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenExport}
            disabled={!hasExportableText}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{t.nav.exportBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E4E4DF] text-[#18181B] md:hidden dark:border-[#27272A] dark:text-[#F4F4F0]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#E4E4DF] bg-[#F8F8F6] px-4 py-3 md:hidden dark:border-[#27272A] dark:bg-[#0D0D0F]">
          <nav className="flex flex-col gap-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  setMobileOpen(false);
                }}
                className={`rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  activeSection === item.id
                    ? 'bg-[#EAEAE5] text-[#18181B] dark:bg-[#1C1C21] dark:text-[#F4F4F0]'
                    : 'text-[#6B6B68] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F0]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>
      )}
    </header>
  );
}
