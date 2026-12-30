import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  FolderOpen,
  Languages,
  Moon,
  Search,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Lang } from '../data/i18n';
import type { AppRoute, LandProject } from '../types';
import { AppDialog } from './AppDialog';

export interface CommandAction {
  id: string;
  label: string;
  group: string;
  hint?: string;
  icon: LucideIcon;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  lang: Lang;
  onClose: () => void;
  navCommands: Array<{ id: AppRoute; label: string; group: string; icon: LucideIcon }>;
  projects: LandProject[];
  onNavigate: (route: AppRoute) => void;
  onOpenProject: (project: LandProject) => void;
  onOpenCalc: () => void;
  onToggleLang: () => void;
  onToggleTheme: () => void;
}

export function CommandPalette({
  open,
  lang,
  onClose,
  navCommands,
  projects,
  onNavigate,
  onOpenProject,
  onOpenCalc,
  onToggleLang,
  onToggleTheme,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      const t = window.setTimeout(() => inputRef.current?.focus(), 40);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  const actions = useMemo<CommandAction[]>(() => {
    const items: CommandAction[] = navCommands.map((n) => ({
      id: `nav_${n.id}`,
      label: n.label,
      group: lang === 'hi' ? 'नेविगेशन' : 'Navigation',
      icon: n.icon,
      run: () => onNavigate(n.id),
    }));

    items.push(
      {
        id: 'act_calc',
        label: lang === 'hi' ? 'भूमि कैलकुलेटर खोलें' : 'Open Land Calculator',
        group: lang === 'hi' ? 'त्वरित कार्य' : 'Quick Actions',
        hint: 'Ctrl+.',
        icon: Calculator,
        run: onOpenCalc,
      },
      {
        id: 'act_lang',
        label: lang === 'hi' ? 'भाषा अंग्रेज़ी करें' : 'Switch language to हिन्दी',
        group: lang === 'hi' ? 'त्वरित कार्य' : 'Quick Actions',
        icon: Languages,
        run: onToggleLang,
      },
      {
        id: 'act_theme',
        label: lang === 'hi' ? 'लाइट / डार्क थीम बदलें' : 'Toggle Light / Dark Theme',
        group: lang === 'hi' ? 'त्वरित कार्य' : 'Quick Actions',
        icon: Moon,
        run: onToggleTheme,
      }
    );

    for (const p of projects.filter((x) => !x.archived).slice(0, 12)) {
      items.push({
        id: `proj_${p.id}`,
        label: p.name,
        group: lang === 'hi' ? 'प्रोजेक्ट्स' : 'Projects',
        hint: [p.mouza, p.khesraNo].filter(Boolean).join(' · '),
        icon: FolderOpen,
        run: () => onOpenProject(p),
      });
    }

    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        i.group.toLowerCase().includes(q) ||
        (i.hint?.toLowerCase().includes(q) ?? false)
    );
  }, [navCommands, projects, query, lang, onNavigate, onOpenProject, onOpenCalc, onToggleLang, onToggleTheme]);

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title={lang === 'hi' ? 'कमांड पैलेट और खोज' : 'Command Palette & Search'}
    >
      <div className="cmd-search">
        <Search size={16} aria-hidden="true" />
        <input
          ref={inputRef}
          className="cmd-input"
          placeholder={
            lang === 'hi'
              ? 'सेक्शन, प्रोजेक्ट, टूल या कार्य खोजें…'
              : 'Jump to section, project, tool, or action…'
          }
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && actions.length > 0) {
              e.preventDefault();
              actions[0].run();
              onClose();
            }
          }}
        />
        <kbd className="kbd-hint">ESC</kbd>
      </div>

      <div className="cmd-list" role="listbox" aria-label="Commands">
        {actions.length === 0 ? (
          <div className="cmd-empty">
            {lang === 'hi' ? 'कोई परिणाम नहीं मिला।' : 'No matching commands or projects.'}
          </div>
        ) : (
          actions.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className="cmd-item"
                onClick={() => {
                  item.run();
                  onClose();
                }}
              >
                <span className="cmd-item-left">
                  <Icon size={15} aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.hint && <span className="cmd-item-hint">{item.hint}</span>}
                </span>
                <span className="cmd-item-group">
                  {item.group}
                  <ArrowRight size={12} aria-hidden="true" />
                </span>
              </button>
            );
          })
        )}
      </div>
    </AppDialog>
  );
}
