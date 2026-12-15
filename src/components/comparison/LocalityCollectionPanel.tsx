import { type FormEvent, useState } from 'react';
import {
  BarChart3,
  Crosshair,
  FolderOpen,
  MapPinPlus,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import type { BioclimPointResult, RasterSourceDiagnostics } from '../../types/bioclima';
import {
  type BioclimLocalityRecord,
  LOCALITY_MARKER_COLORS,
  type LocalityCollection,
} from '../../types/comparison';
import type { Coordinates, MapToolMode, SelectedLocation } from '../../types/geo';
import { formatDecimalCoord } from '../../utils/geodesy';

interface LocalityCollectionPanelProps {
  localities: BioclimLocalityRecord[];
  savedCollections: LocalityCollection[];
  activeCollectionId: string | null;
  addingByClick: boolean;
  statusMessage: { type: 'info' | 'error'; text: string } | null;
  diagnostics: RasterSourceDiagnostics | null;
  selectedLocation: SelectedLocation | null;
  pointResult: BioclimPointResult;
  toolMode: MapToolMode;
  onActivateMultiClickMode: () => void;
  onAddCurrentPoint: () => void;
  onUpdateName: (id: string, name: string) => void;
  onUpdateColor: (id: string, color: string) => void;
  onRemoveLocality: (id: string) => void;
  onClearWorking: () => void;
  onFocusLocality: (coords: Coordinates) => void;
  onSaveCollection: (name: string) => void;
  onLoadCollection: (id: string) => void;
  onDeleteCollection: (id: string) => void;
  onOpenComparisonWorkspace: () => void;
}

export function LocalityCollectionPanel({
  localities,
  savedCollections,
  activeCollectionId,
  addingByClick,
  statusMessage,
  diagnostics,
  selectedLocation,
  pointResult,
  toolMode,
  onActivateMultiClickMode,
  onAddCurrentPoint,
  onUpdateName,
  onUpdateColor,
  onRemoveLocality,
  onClearWorking,
  onFocusLocality,
  onSaveCollection,
  onLoadCollection,
  onDeleteCollection,
  onOpenComparisonWorkspace,
}: LocalityCollectionPanelProps) {
  const [collectionNameInput, setCollectionNameInput] = useState('');
  const [colorPickerForId, setColorPickerForId] = useState<string | null>(null);
  const [showSavedCollections, setShowSavedCollections] = useState(false);

  const canAddCurrent = Boolean(
    diagnostics && selectedLocation && pointResult.status === 'ok',
  );
  const isMultiClickActive = toolMode === 'add-locality';

  const handleSaveSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!collectionNameInput.trim() || localities.length === 0) return;
    onSaveCollection(collectionNameInput);
    setCollectionNameInput('');
  };

  return (
    <section className="p-4 space-y-3" aria-labelledby="section-locality-comparison">
      <div className="flex items-baseline justify-between gap-2">
        <h3
          id="section-locality-comparison"
          className="text-xs font-semibold text-slate-800 dark:text-slate-200"
        >
          Comparación de localidades
        </h3>
        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {localities.length} {localities.length === 1 ? 'localidad' : 'localidades'}
        </span>
      </div>

      {/* Acciones de captura de localidades */}
      <div className="space-y-2">
        <div className="grid grid-cols-1 gap-1.5">
          <button
            type="button"
            disabled={!diagnostics || addingByClick}
            onClick={onActivateMultiClickMode}
            aria-pressed={isMultiClickActive}
            className={`h-9 px-3 inline-flex items-center justify-center gap-2 rounded-md border text-xs font-medium transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap ${
              isMultiClickActive
                ? 'bg-teal-700 dark:bg-teal-600 text-white border-teal-700 dark:border-teal-600'
                : 'bg-slate-50 dark:bg-[#0B1117] text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <MapPinPlus className="w-4 h-4 shrink-0" />
            <span>
              {isMultiClickActive
                ? 'Modo clic múltiple activo'
                : 'Agregar localidades en mapa'}
            </span>
          </button>

          <button
            type="button"
            disabled={!canAddCurrent}
            onClick={onAddCurrentPoint}
            className="h-8 px-2.5 inline-flex items-center justify-center gap-1.5 text-[11.5px] font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/50 disabled:opacity-45 border border-teal-200 dark:border-teal-800 rounded transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>Agregar punto seleccionado</span>
          </button>
        </div>

        {!diagnostics && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
            Cargue primero un archivo GeoTIFF WorldClim 2.1 para registrar localidades con sus 19
            variables bioclimáticas.
          </p>
        )}

        {statusMessage && (
          <p
            role={statusMessage.type === 'error' ? 'alert' : 'status'}
            className={`text-[11px] leading-snug ${
              statusMessage.type === 'error'
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-teal-700 dark:text-teal-400'
            }`}
          >
            {statusMessage.text}
          </p>
        )}
      </div>

      {/* Lista editable de localidades en la colección de trabajo */}
      {localities.length > 0 && (
        <div className="space-y-2.5">
          <div className="max-h-56 overflow-y-auto bioclima-scroll border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-100 dark:divide-slate-800/80">
            {localities.map((loc) => (
              <div key={loc.id} className="p-2 space-y-1.5 bg-white dark:bg-[#111822]">
                <div className="flex items-center gap-1.5">
                  {/* Botón de color de marcador */}
                  <button
                    type="button"
                    onClick={() =>
                      setColorPickerForId((prev) => (prev === loc.id ? null : loc.id))
                    }
                    title="Cambiar color de marcador"
                    aria-label={`Cambiar color de marcador de ${loc.name}`}
                    className="w-5 h-5 rounded-full border border-black/20 shrink-0 cursor-pointer"
                    style={{ backgroundColor: loc.markerColor }}
                  />

                  <span className="text-[10.5px] font-mono font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                    {loc.code}
                  </span>

                  <input
                    type="text"
                    value={loc.name}
                    onChange={(e) => onUpdateName(loc.id, e.target.value)}
                    aria-label={`Nombre de localidad ${loc.code}`}
                    className="flex-1 min-w-0 h-7 px-1.5 text-xs bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
                  />

                  <button
                    type="button"
                    onClick={() => onFocusLocality(loc.coordinates)}
                    title="Centrar mapa en esta localidad"
                    aria-label={`Centrar mapa en ${loc.name}`}
                    className="w-7 h-7 inline-flex items-center justify-center rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer shrink-0"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onRemoveLocality(loc.id)}
                    title="Eliminar localidad"
                    aria-label={`Eliminar ${loc.name}`}
                    className="w-7 h-7 inline-flex items-center justify-center rounded text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {colorPickerForId === loc.id && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 pl-1">
                    {LOCALITY_MARKER_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => {
                          onUpdateColor(loc.id, hex);
                          setColorPickerForId(null);
                        }}
                        aria-label={`Seleccionar color ${hex}`}
                        className={`w-4 h-4 rounded-full cursor-pointer border ${
                          loc.markerColor === hex
                            ? 'ring-2 ring-offset-1 ring-slate-900 dark:ring-white border-white'
                            : 'border-black/20'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                )}

                <div className="text-[10.5px] font-mono tabular-nums text-slate-500 dark:text-slate-400 pl-6">
                  {formatDecimalCoord(loc.coordinates.lat, 4)}°,{' '}
                  {formatDecimalCoord(loc.coordinates.lng, 4)}° · {loc.datasetName} (
                  {loc.climatePeriod})
                </div>
              </div>
            ))}
          </div>

          {/* Botón principal para abrir el espacio de análisis comparativo */}
          <button
            type="button"
            onClick={onOpenComparisonWorkspace}
            className="w-full h-9 px-3 inline-flex items-center justify-center gap-2 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <BarChart3 className="w-4 h-4 shrink-0" />
            <span>
              Abrir análisis comparativo ({localities.length})
            </span>
          </button>

          {/* Guardar colección actual en IndexedDB */}
          <form onSubmit={handleSaveSubmit} className="flex items-center gap-1.5">
            <input
              type="text"
              value={collectionNameInput}
              onChange={(e) => setCollectionNameInput(e.target.value)}
              placeholder="Nombre de colección..."
              aria-label="Nombre para guardar colección de localidades"
              className="flex-1 min-w-0 h-8 px-2 text-xs bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
            />
            <button
              type="submit"
              disabled={!collectionNameInput.trim()}
              title="Guardar colección en IndexedDB"
              className="h-8 px-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 disabled:opacity-40 rounded transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Guardar</span>
            </button>
          </form>

          <div className="flex items-center justify-between text-[11px]">
            <button
              type="button"
              onClick={() => setShowSavedCollections((prev) => !prev)}
              className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>
                Colecciones guardadas ({savedCollections.length})
              </span>
            </button>

            <button
              type="button"
              onClick={onClearWorking}
              className="text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
            >
              Vaciar lista
            </button>
          </div>
        </div>
      )}

      {/* Acceso a colecciones guardadas aun cuando la lista actual está vacía */}
      {localities.length === 0 && savedCollections.length > 0 && (
        <button
          type="button"
          onClick={() => setShowSavedCollections((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          <span>Recuperar colección guardada ({savedCollections.length})</span>
        </button>
      )}

      {showSavedCollections && (
        <div className="border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-100 dark:divide-slate-800/80 bg-slate-50/70 dark:bg-[#0B1117]/70">
          {savedCollections.length === 0 ? (
            <p className="p-2.5 text-[11px] text-slate-500 dark:text-slate-400">
              No hay colecciones guardadas todavía en este navegador.
            </p>
          ) : (
            savedCollections.map((col) => (
              <div
                key={col.id}
                className="px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-800 dark:text-slate-100 truncate">
                    {col.name}
                    {activeCollectionId === col.id ? ' (activa)' : ''}
                  </div>
                  <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                    {col.localities.length} localidades
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onLoadCollection(col.id)}
                    className="h-7 px-2 text-[11px] font-medium text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded cursor-pointer"
                  >
                    Cargar
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteCollection(col.id)}
                    aria-label={`Eliminar colección ${col.name}`}
                    className="w-7 h-7 inline-flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
}
