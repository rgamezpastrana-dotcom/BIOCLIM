import { useCallback, useEffect, useRef, useState } from 'react';
import type { GeoTIFFImage } from 'geotiff';
import {
  BIOCLIM_VARIABLES,
  HIGHLIGHTED_BIO_CODES,
  PLUVIOMETRIC_VARIABLES,
  THERMAL_VARIABLES,
} from '../config/worldclim';
import { reverseGeocode } from '../services/geocodingService';
import {
  deleteSavedCollection,
  listSavedCollections,
  loadWorkingLocalities,
  saveNamedCollection,
  saveWorkingLocalities,
} from '../services/localityStorageService';
import { identifyRasterValuesAtPoint } from '../services/rasterVisualizationEngine';
import type {
  BioclimPointResult,
  RasterSourceDiagnostics,
  RasterValueStatus,
} from '../types/bioclima';
import {
  type BioclimLocalityRecord,
  type DistanceMetric,
  LOCALITY_MARKER_COLORS,
  type LocalityCollection,
  type NormalizationMethod,
} from '../types/comparison';
import type { Coordinates, SelectedLocation } from '../types/geo';

const ALL_BIO_CODES = BIOCLIM_VARIABLES.map((v) => v.code);
const ALL_BAND_INDICES = BIOCLIM_VARIABLES.map((v) => v.index);

function nextLocalityCode(existing: BioclimLocalityRecord[]): string {
  const used = new Set(existing.map((item) => item.code));
  let n = existing.length + 1;
  while (used.has(`L${n}`)) {
    n += 1;
  }
  return `L${n}`;
}

function nextMarkerColor(existing: BioclimLocalityRecord[]): string {
  return LOCALITY_MARKER_COLORS[existing.length % LOCALITY_MARKER_COLORS.length];
}

function createRecordId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `loc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useLocalityComparison() {
  const [localities, setLocalities] = useState<BioclimLocalityRecord[]>([]);
  const [savedCollections, setSavedCollections] = useState<LocalityCollection[]>([]);
  const [activeCollectionId, setActiveCollectionId] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const [addingByClick, setAddingByClick] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'info' | 'error';
    text: string;
  } | null>(null);

  const [selectedVariableCodes, setSelectedVariableCodes] = useState<string[]>(ALL_BIO_CODES);
  const [normalization, setNormalization] = useState<NormalizationMethod>('minmax');
  const [distanceMetric, setDistanceMetric] = useState<DistanceMetric>('euclidean');

  const manuallyRenamedIdsRef = useRef<Set<string>>(new Set());

  // Cargar colecciones almacenadas en IndexedDB al iniciar
  useEffect(() => {
    let active = true;
    Promise.all([loadWorkingLocalities(), listSavedCollections()])
      .then(([working, saved]) => {
        if (!active) return;
        setLocalities(working);
        setSavedCollections(saved);
        setHydrated(true);
      })
      .catch(() => {
        if (!active) return;
        setHydrated(true);
      });

    return () => {
      active = false;
    };
  }, []);

  // Persistir automáticamente la colección activa de trabajo en IndexedDB
  useEffect(() => {
    if (!hydrated) return;
    void saveWorkingLocalities(localities);
  }, [localities, hydrated]);

  const addFromCurrentPoint = useCallback(
    (
      selectedLocation: SelectedLocation | null,
      pointResult: BioclimPointResult,
      diagnostics: RasterSourceDiagnostics | null,
    ): boolean => {
      if (!diagnostics) {
        setStatusMessage({
          type: 'error',
          text: 'Cargue primero un archivo GeoTIFF de WorldClim 2.1 para registrar localidades con BIO1–BIO19.',
        });
        return false;
      }
      if (!selectedLocation) {
        setStatusMessage({
          type: 'error',
          text: 'Seleccione primero un punto sobre el mapa para agregarlo a la colección.',
        });
        return false;
      }
      if (pointResult.status === 'out-of-bounds') {
        setStatusMessage({
          type: 'error',
          text: 'El punto seleccionado está fuera de la cobertura del archivo GeoTIFF.',
        });
        return false;
      }
      if (pointResult.status === 'all-nodata') {
        setStatusMessage({
          type: 'error',
          text: 'El píxel seleccionado contiene NoData en las 19 bandas y no puede agregarse.',
        });
        return false;
      }
      if (pointResult.status !== 'ok' || pointResult.readings.length === 0) {
        setStatusMessage({
          type: 'error',
          text: 'Espere a que finalice la lectura bioclimática del punto antes de agregarlo.',
        });
        return false;
      }

      const values: Record<string, number | null> = {};
      const valueStatuses: Record<string, RasterValueStatus> = {};
      for (const reading of pointResult.readings) {
        values[reading.spec.code] = reading.value;
        valueStatuses[reading.spec.code] = reading.status;
      }

      setLocalities((prev) => {
        const code = nextLocalityCode(prev);
        const defaultName =
          selectedLocation.locality?.primaryName || `Localidad ${prev.length + 1}`;
        const record: BioclimLocalityRecord = {
          id: createRecordId(),
          code,
          name: defaultName,
          coordinates: selectedLocation.coordinates,
          pixelCenter: pointResult.pixel?.center ?? null,
          markerColor: nextMarkerColor(prev),
          values,
          valueStatuses,
          sourceName: diagnostics.sourceName,
          datasetName: diagnostics.datasetName,
          climatePeriod: diagnostics.period,
          resolutionArcSec: diagnostics.resolutionArcSec,
          createdAt: new Date().toISOString(),
        };
        return [...prev, record];
      });

      setStatusMessage({
        type: 'info',
        text: 'Localidad agregada a la colección de comparación.',
      });
      return true;
    },
    [],
  );

  const addLocalityByMapClick = useCallback(
    async (
      coords: Coordinates,
      rasterImage: GeoTIFFImage | null,
      diagnostics: RasterSourceDiagnostics | null,
      customPointExtractor?: (c: Coordinates) => Promise<BioclimPointResult>,
    ): Promise<boolean> => {
      if (!diagnostics || (!rasterImage && !customPointExtractor)) {
        setStatusMessage({
          type: 'error',
          text: 'Cargue una fuente climática (WorldClim 2.1, CHELSA 2.1 o GeoTIFF) antes de registrar múltiples localidades.',
        });
        return false;
      }

      setAddingByClick(true);
      setStatusMessage(null);

      try {
        const values: Record<string, number | null> = {};
        const valueStatuses: Record<string, RasterValueStatus> = {};
        let pixelCenter: Coordinates | null = null;

        if (rasterImage) {
          const extracted = await identifyRasterValuesAtPoint(
            rasterImage,
            diagnostics,
            coords,
            ALL_BAND_INDICES,
          );

          if (extracted.status === 'out-of-bounds') {
            setStatusMessage({
              type: 'error',
              text: 'El punto marcado se ubica fuera de la cobertura geográfica de la fuente ráster.',
            });
            return false;
          }

          if (extracted.status === 'all-nodata') {
            setStatusMessage({
              type: 'error',
              text: 'El píxel seleccionado contiene NoData en las 19 bandas (cuerpo de agua o máscara).',
            });
            return false;
          }

          for (const entry of extracted.entries) {
            values[entry.spec.code] = entry.value;
            valueStatuses[entry.spec.code] = entry.status;
          }
          pixelCenter = extracted.pixel?.center ?? null;
        } else if (customPointExtractor) {
          const extracted = await customPointExtractor(coords);

          if (extracted.status === 'out-of-bounds') {
            setStatusMessage({
              type: 'error',
              text: 'El punto marcado se ubica fuera de la cobertura geográfica de la fuente climática.',
            });
            return false;
          }
          if (extracted.status === 'all-nodata') {
            setStatusMessage({
              type: 'error',
              text: 'El píxel seleccionado contiene NoData en las 19 bandas.',
            });
            return false;
          }
          if (extracted.status !== 'ok' || extracted.readings.length === 0) {
            setStatusMessage({
              type: 'error',
              text:
                extracted.errorMessage ||
                'No fue posible recuperar las 19 variables bioclimáticas de este punto.',
            });
            return false;
          }

          for (const reading of extracted.readings) {
            values[reading.spec.code] = reading.value;
            valueStatuses[reading.spec.code] = reading.status;
          }
          pixelCenter = extracted.pixel?.center ?? null;
        }

        const recordId = createRecordId();
        let assignedCode = 'L1';

        setLocalities((prev) => {
          assignedCode = nextLocalityCode(prev);
          const record: BioclimLocalityRecord = {
            id: recordId,
            code: assignedCode,
            name: `Localidad ${prev.length + 1}`,
            coordinates: coords,
            pixelCenter,
            markerColor: nextMarkerColor(prev),
            values,
            valueStatuses,
            sourceName: diagnostics.sourceName,
            datasetName: diagnostics.datasetName,
            climatePeriod: diagnostics.period,
            resolutionArcSec: diagnostics.resolutionArcSec,
            createdAt: new Date().toISOString(),
          };
          return [...prev, record];
        });

        setStatusMessage({
          type: 'info',
          text: `Localidad ${assignedCode} registrada con 19 variables BIO (${diagnostics.datasetName}).`,
        });

        // Enriquecer nombre automáticamente con geocodificación inversa si el usuario no la ha renombrado
        reverseGeocode(coords)
          .then((locInfo) => {
            if (!locInfo?.primaryName || manuallyRenamedIdsRef.current.has(recordId)) return;
            setLocalities((current) =>
              current.map((item) =>
                item.id === recordId ? { ...item, name: locInfo.primaryName } : item,
              ),
            );
          })
          .catch(() => {
            // Mantener nombre asignado si no hay conexión a Nominatim
          });

        return true;
      } catch (err: unknown) {
        setStatusMessage({
          type: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'No fue posible extraer las variables bioclimáticas de este punto.',
        });
        return false;
      } finally {
        setAddingByClick(false);
      }
    },
    [],
  );

  const updateLocalityName = useCallback((id: string, name: string) => {
    manuallyRenamedIdsRef.current.add(id);
    setLocalities((prev) =>
      prev.map((item) => (item.id === id ? { ...item, name } : item)),
    );
  }, []);

  const updateLocalityColor = useCallback((id: string, markerColor: string) => {
    setLocalities((prev) =>
      prev.map((item) => (item.id === id ? { ...item, markerColor } : item)),
    );
  }, []);

  const removeLocality = useCallback((id: string) => {
    setLocalities((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearWorkingCollection = useCallback(() => {
    setLocalities([]);
    setActiveCollectionId(null);
    setStatusMessage(null);
  }, []);

  const saveCurrentCollection = useCallback(
    async (collectionName: string) => {
      const trimmed = collectionName.trim();
      if (!trimmed || localities.length === 0) return;

      const now = new Date().toISOString();
      const existing = savedCollections.find(
        (c) => c.name.toLowerCase() === trimmed.toLowerCase(),
      );

      const record: LocalityCollection = {
        id: existing ? existing.id : createRecordId(),
        name: trimmed,
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now,
        localities,
      };

      await saveNamedCollection(record);
      const updatedList = await listSavedCollections();
      setSavedCollections(updatedList);
      setActiveCollectionId(record.id);
      setStatusMessage({
        type: 'info',
        text: `Colección "${trimmed}" guardada en almacenamiento local (${localities.length} localidades).`,
      });
    },
    [localities, savedCollections],
  );

  const loadCollectionById = useCallback(
    (collectionId: string) => {
      const found = savedCollections.find((c) => c.id === collectionId);
      if (!found) return;
      setLocalities(found.localities);
      setActiveCollectionId(found.id);
      setStatusMessage({
        type: 'info',
        text: `Colección "${found.name}" cargada (${found.localities.length} localidades).`,
      });
    },
    [savedCollections],
  );

  const removeSavedCollectionById = useCallback(
    async (collectionId: string) => {
      await deleteSavedCollection(collectionId);
      const updatedList = await listSavedCollections();
      setSavedCollections(updatedList);
      if (activeCollectionId === collectionId) {
        setActiveCollectionId(null);
      }
      setStatusMessage({
        type: 'info',
        text: 'Colección eliminada del almacenamiento local.',
      });
    },
    [activeCollectionId],
  );

  const toggleVariableSelection = useCallback((code: string) => {
    setSelectedVariableCodes((prev) => {
      if (prev.includes(code)) {
        if (prev.length <= 1) return prev;
        return prev.filter((c) => c !== code);
      }
      const nextSet = new Set([...prev, code]);
      return ALL_BIO_CODES.filter((c) => nextSet.has(c));
    });
  }, []);

  const applyVariablePreset = useCallback((preset: 'all' | 'thermal' | 'pluviometric' | 'key') => {
    if (preset === 'all') {
      setSelectedVariableCodes(ALL_BIO_CODES);
    } else if (preset === 'thermal') {
      setSelectedVariableCodes(THERMAL_VARIABLES.map((v) => v.code));
    } else if (preset === 'pluviometric') {
      setSelectedVariableCodes(PLUVIOMETRIC_VARIABLES.map((v) => v.code));
    } else {
      setSelectedVariableCodes([...HIGHLIGHTED_BIO_CODES]);
    }
  }, []);

  return {
    localities,
    savedCollections,
    activeCollectionId,
    addingByClick,
    statusMessage,
    selectedVariableCodes,
    normalization,
    distanceMetric,
    setNormalization,
    setDistanceMetric,
    toggleVariableSelection,
    applyVariablePreset,
    addFromCurrentPoint,
    addLocalityByMapClick,
    updateLocalityName,
    updateLocalityColor,
    removeLocality,
    clearWorkingCollection,
    saveCurrentCollection,
    loadCollectionById,
    removeSavedCollectionById,
  };
}
