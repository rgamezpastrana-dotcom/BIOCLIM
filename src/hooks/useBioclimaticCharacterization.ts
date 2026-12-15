import { useCallback, useEffect, useRef, useState } from 'react';
import type { GeoTIFFImage } from 'geotiff';
import { WORLDCLIM_MEXICO_URL } from '../config/worldclim';
import {
  probeRemoteGeoTiffSource,
  WorldClimRasterSession,
} from '../services/worldclimGeoTiffService';
import type {
  BioclimErrorCategory,
  BioclimPointResult,
  RasterSourceDiagnostics,
  RemoteProbeDiagnostics,
} from '../types/bioclima';
import type { Coordinates } from '../types/geo';

export type BioclimSourceMode = 'local' | 'remote';

const EMPTY_NO_SOURCE_RESULT: BioclimPointResult = {
  status: 'no-source',
  queryCoords: null,
  pixel: null,
  readings: [],
  validCount: 0,
  zeroCount: 0,
  noDataCount: 0,
  readDurationMs: null,
};

function classifyError(error: unknown): { category: BioclimErrorCategory; message: string } {
  if (error instanceof TypeError) {
    return {
      category: 'cors',
      message:
        'Error de red o restricción CORS al acceder al archivo remoto. Verifique la conectividad o cargue el GeoTIFF desde su equipo.',
    };
  }
  if (error instanceof Error) {
    const lower = error.message.toLowerCase();
    if (lower.includes('cors') || lower.includes('failed to fetch') || lower.includes('network')) {
      return {
        category: 'network',
        message: error.message,
      };
    }
    if (
      lower.includes('tiff') ||
      lower.includes('geotiff') ||
      lower.includes('magic') ||
      lower.includes('etiquetas georreferenciadas')
    ) {
      return {
        category: 'format',
        message: `Archivo GeoTIFF no válido o incompatible: ${error.message}`,
      };
    }
    return {
      category: 'read',
      message: error.message,
    };
  }
  return {
    category: 'read',
    message: 'Ocurrió un error inesperado al leer los datos ráster.',
  };
}

export function useBioclimaticCharacterization(selectedCoordinates: Coordinates | null) {
  const sessionRef = useRef<WorldClimRasterSession | null>(null);
  const querySeqRef = useRef(0);
  const probeAbortRef = useRef<AbortController | null>(null);

  const [sourceMode, setSourceMode] = useState<BioclimSourceMode>('local');
  const [remoteUrl, setRemoteUrl] = useState<string>(WORLDCLIM_MEXICO_URL);
  const [sourceLoading, setSourceLoading] = useState<boolean>(false);
  const [sourceError, setSourceError] = useState<{
    category: BioclimErrorCategory;
    message: string;
  } | null>(null);
  const [diagnostics, setDiagnostics] = useState<RasterSourceDiagnostics | null>(null);
  const [rasterImage, setRasterImage] = useState<GeoTIFFImage | null>(null);
  const [remoteProbe, setRemoteProbe] = useState<RemoteProbeDiagnostics | null>(null);
  const [pointResult, setPointResult] = useState<BioclimPointResult>(EMPTY_NO_SOURCE_RESULT);

  useEffect(() => {
    return () => {
      probeAbortRef.current?.abort();
      sessionRef.current?.close();
      sessionRef.current = null;
    };
  }, []);

  const runExtraction = useCallback(async (coords: Coordinates | null) => {
    const session = sessionRef.current;
    querySeqRef.current += 1;
    const seq = querySeqRef.current;

    if (!session) {
      setPointResult(EMPTY_NO_SOURCE_RESULT);
      return;
    }

    if (!coords) {
      setPointResult({
        status: 'idle',
        queryCoords: null,
        pixel: null,
        readings: [],
        validCount: 0,
        zeroCount: 0,
        noDataCount: 0,
        readDurationMs: null,
      });
      return;
    }

    setPointResult((prev) => ({
      ...prev,
      status: 'loading',
      queryCoords: coords,
      errorMessage: undefined,
      errorCategory: undefined,
    }));

    try {
      const result = await session.extractPoint(coords);
      if (querySeqRef.current !== seq) return;
      setPointResult(result);
    } catch (error: unknown) {
      if (querySeqRef.current !== seq) return;
      const classified = classifyError(error);
      setPointResult({
        status: 'error',
        queryCoords: coords,
        pixel: null,
        readings: [],
        validCount: 0,
        zeroCount: 0,
        noDataCount: 0,
        readDurationMs: null,
        errorCategory: classified.category,
        errorMessage: classified.message,
      });
    }
  }, []);

  // Re-extraer automáticamente al cambiar el punto seleccionado
  useEffect(() => {
    void runExtraction(selectedCoordinates);
  }, [selectedCoordinates, diagnostics, runExtraction]);

  const loadLocalFile = useCallback(async (file: File) => {
    probeAbortRef.current?.abort();
    setSourceLoading(true);
    setSourceError(null);

    try {
      const nextSession = await WorldClimRasterSession.fromLocalFile(file);
      sessionRef.current?.close();
      sessionRef.current = nextSession;
      setRasterImage(nextSession.getImage());
      setDiagnostics(nextSession.diagnostics);
      setSourceMode('local');
    } catch (error: unknown) {
      const classified = classifyError(error);
      setSourceError(classified);
    } finally {
      setSourceLoading(false);
    }
  }, []);

  const connectRemoteUrl = useCallback(async (urlToCheck: string) => {
    const trimmed = urlToCheck.trim();
    setRemoteUrl(trimmed);
    probeAbortRef.current?.abort();
    const controller = new AbortController();
    probeAbortRef.current = controller;

    setSourceLoading(true);
    setSourceError(null);

    try {
      const probe = await probeRemoteGeoTiffSource(trimmed, controller.signal);
      if (controller.signal.aborted) return;
      setRemoteProbe(probe);

      if (!probe.canConnectDirectly) {
        setSourceError({
          category: probe.corsStatus === 'blocked' ? 'cors' : 'network',
          message: probe.detail,
        });
        return;
      }

      const nextSession = await WorldClimRasterSession.fromRemoteUrl(trimmed, probe);
      if (controller.signal.aborted) {
        nextSession.close();
        return;
      }

      sessionRef.current?.close();
      sessionRef.current = nextSession;
      setRasterImage(nextSession.getImage());
      setDiagnostics(nextSession.diagnostics);
      setSourceMode('remote');
    } catch (error: unknown) {
      if (controller.signal.aborted) return;
      const classified = classifyError(error);
      setSourceError(classified);
    } finally {
      if (!controller.signal.aborted) {
        setSourceLoading(false);
      }
    }
  }, []);

  const unloadSource = useCallback(() => {
    probeAbortRef.current?.abort();
    sessionRef.current?.close();
    sessionRef.current = null;
    setRasterImage(null);
    setDiagnostics(null);
    setSourceError(null);
    setPointResult(EMPTY_NO_SOURCE_RESULT);
  }, []);

  return {
    sourceMode,
    setSourceMode,
    remoteUrl,
    setRemoteUrl,
    sourceLoading,
    sourceError,
    diagnostics,
    rasterImage,
    remoteProbe,
    pointResult,
    loadLocalFile,
    connectRemoteUrl,
    unloadSource,
  };
}
