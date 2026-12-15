import {
  BarChart3,
  Moon,
  PanelLeft,
  PanelRight,
  Sun,
} from 'lucide-react';
import type { ThemeMode } from '../../types/geo';

interface HeaderBarProps {
  theme: ThemeMode;
  leftPanelOpen: boolean;
  rightPanelOpen: boolean;
  comparisonOpen: boolean;
  localityCount: number;
  onToggleTheme: () => void;
  onToggleLeftPanel: () => void;
  onToggleRightPanel: () => void;
  onToggleComparison: () => void;
}

export function HeaderBar({
  theme,
  leftPanelOpen,
  rightPanelOpen,
  comparisonOpen,
  localityCount,
  onToggleTheme,
  onToggleLeftPanel,
  onToggleRightPanel,
  onToggleComparison,
}: HeaderBarProps) {
  return (
    <header className="h-[52px] shrink-0 flex items-center justify-between gap-4 px-4 bg-white dark:bg-[#111822] border-b border-slate-200 dark:border-slate-800 z-30">
      {/* Identidad principal de la aplicación */}
      <div className="flex items-baseline gap-2.5 min-w-0">
        <h1 className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0">
          BIOCLIMA
        </h1>
        <span
          aria-hidden="true"
          className="hidden sm:inline text-slate-300 dark:text-slate-600 select-none"
        >
          /
        </span>
        <span className="hidden sm:inline text-xs font-medium text-slate-600 dark:text-slate-400 truncate">
          Explorador de Variables Bioclimáticas
        </span>
      </div>

      {/* Controles funcionales de paneles y apariencia */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onToggleLeftPanel}
          aria-pressed={leftPanelOpen}
          title={leftPanelOpen ? 'Plegar panel de herramientas y capas' : 'Desplegar panel de herramientas y capas'}
          className={`h-9 px-2.5 inline-flex items-center gap-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
            leftPanelOpen
              ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <PanelLeft className="w-4 h-4 shrink-0" />
          <span className="hidden md:inline">Herramientas</span>
        </button>

        <button
          type="button"
          onClick={onToggleRightPanel}
          aria-pressed={rightPanelOpen}
          title={rightPanelOpen ? 'Plegar panel de resultados' : 'Desplegar panel de resultados'}
          className={`h-9 px-2.5 inline-flex items-center gap-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
            rightPanelOpen
              ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <PanelRight className="w-4 h-4 shrink-0" />
          <span className="hidden md:inline">Resultados</span>
        </button>

        <button
          type="button"
          onClick={onToggleComparison}
          aria-pressed={comparisonOpen}
          title="Abrir o cerrar comparación bioclimática de localidades"
          className={`h-9 px-2.5 inline-flex items-center gap-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
            comparisonOpen
              ? 'bg-teal-700 dark:bg-teal-600 text-white'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <BarChart3 className="w-4 h-4 shrink-0" />
          <span className="hidden md:inline">
            Comparación{localityCount > 0 ? ` (${localityCount})` : ''}
          </span>
        </button>

        <span
          aria-hidden="true"
          className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-1"
        />

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
          title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
          className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="hidden sm:inline">Modo claro</span>
            </>
          ) : (
            <>
              <Moon className="w-4 h-4 text-slate-600 shrink-0" />
              <span className="hidden sm:inline">Modo oscuro</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
