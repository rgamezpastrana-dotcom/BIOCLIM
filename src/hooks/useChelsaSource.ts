import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GeoTIFFImage } from 'geotiff';
import {
  CHELSA_CATALOG,
  CHELSA_DATASET_LABEL,
  CHELSA_HOSTING_OPTIONS,
  CHELSA_OFFICIAL_BASE_URL,
  CHELSA_PERIOD,
  chelsaURL,
} from '../config/chelsa';
import {
  buildChelsaCogDiagnostics,
  chelsaStateToBioclimPointResult,
  MultibandCustomRasterSession,
  sharedChelsaCogClient,
} from '../services/chelsaGeoTiffService';
import type { BioclimPointResult, RasterSourceDiagnostics } from '../types/bioclima';
import type {
  ChelsaBandReading,
  ChelsaConnectivityProbe,
  ChelsaHostingMode,
  ChelsaPointQueryState,
  ClimateSourceMode,
  CustomScaleProfile,
} from '../types/chelsa';
import type { Coordinates } from '../types/geo';

function createInitialBands(baseUrl: string): ChelsaBandReading[] {
  return CHELSA_CATALOG.map((meta) => ({
    meta,
    status: 'idle',
    valueStatus: null,
    rawValue: null,
    value: null,
    noDataTag: null,
    sourceUrl: chelsaURL(meta.bioNumber, baseUrl),
    readDurationMs: null,
  }));
}

function createEmptyQueryState(baseUrl: string): ChelsaPointQueryState {
  return {
    status: 'idle',
    queryCoords: null,
    pixel: null,
    completedCount: 0,
    totalCount: 19,
    failedCount: 0,
    activeBioNumbers: [],
    bands: createInitialBands(baseUrl),
    readDurationMs: null,
  };
}

const EMPTY_CUSTOM_RESULT: BioclimPointResult = {
  status: 'no-source',
  queryCoords: null,
  pixel: null,
  readings: [],
  validCount: 0,
  zeroCount: 0,
  noDataCount: 0,
  readDurationMs: null,
};

export function useChelsaSource(
  climateSource: ClimateSourceMode,
  selectedCoordinates: Coordinates | null,
) {
  // === Configuración de alojamiento CHELSA 2.1 ===
  const [hostingMode, setHostingMode] = useState<ChelsaHostingMode>('official');
  const [baseUrl, setBaseUrl] = useState<string>(CHELSA_OFFICIAL_BASE_URL);
  const [multibandRemoteUrl, setMultibandRemoteUrl] = useState<string>('');
  const [chelsaMultibandScaleProfile, setChelsaMultibandScaleProfile] =
    useState<CustomScaleProfile>('chelsa-v21');

  const [bio1Probe, setBio1Probe] = useState<ChelsaConnectivityProbe | null>(null);
  const [probingBio1, setProbingBio1] = useState<boolean>(false);

  const [chelsaQueryState, setChelsaQueryState] = useState<ChelsaPointQueryState>(() =>
    createEmptyQueryState(CHELSA_OFFICIAL_BASE_URL),
  );

  // Sesión multibanda para CHELSA (cuando el usuario elige GeoTIFF multibanda regional o local)
  const chelsaMultibandSessionRef = useRef<MultibandCustomRasterSession | null>(null);
  const [chelsaMultibandDiagnostics, setChelsaMultibandDiagnostics] =
    useState<RasterSourceDiagnostics | null>(null);
  const [chelsaMultibandImage, setChelsaMultibandImage] = useState<GeoTIFFImage | null>(null);
  const [chelsaMultibandLoading, setChelsaMultibandLoading] = useState<boolean>(false);
  const [chelsaMultibandError, setChelsaMultibandError] = useState<string | null>(null);
  const [chelsaMultibandPointResult, setChelsaMultibandPointResult] =
    useState<BioclimPointResult>(EMPTY_CUSTOM_RESULT);

  // === Sesión para modalidad "Archivo GeoTIFF personalizado" ===
  const customSessionRef = useRef<MultibandCustomRasterSession | null>(null);
  const [customDiagnostics, setCustomDiagnostics] = useState<RasterSourceDiagnostics | null>(null);
  const [customImage, setCustomImage] = useState<GeoTIFFImage | null>(null);
  const [customLoading, setCustomLoading] = useState<boolean>(false);
  const [customError, setCustomError] = useState<string | null>(null);
  const [customScaleProfile, setCustomScaleProfile] = useState<CustomScaleProfile>('direct');
  const [customScale, setCustomScale] = useState<number>(1);
  const [customOffset, setCustomOffset] = useState<number>(0);
  const [customRemoteUrl, setCustomRemoteUrl] = useState<string>('');
  const [customDatasetName, setCustomDatasetName] = useState<string>('GeoTIFF personalizado');
  const [customPeriod, setCustomPeriod] = useState<string>('Personalizado');
  const [customPointResult, setCustomPointResult] =
    useState<BioclimPointResult>(EMPTY_CUSTOM_RESULT);

  const cogAbortRef = useRef<AbortController | null>(null);
  const probeAbortRef = useRef<AbortController | null>(null);
  const querySeqRef = useRef(0);

  const isCogHosting =
    hostingMode === 'official' ||
    hostingMode === 'r2' ||
    hostingMode === 'b2' ||
    hostingMode === 'institutional';

  const chelsaActive = climateSource === 'chelsa' || climateSource === 'compare-sources';

  useEffect(() => {
    return () => {
      cogAbortRef.current?.abort();
      probeAbortRef.current?.abort();
      chelsaMultibandSessionRef.current?.close();
      customSessionRef.current?.close();
    };
  }, []);

  const handleHostingModeChange = useCallback((mode: ChelsaHostingMode) => {
    setHostingMode(mode);
    setChelsaMultibandError(null);
    if (mode === 'official') {
      setBaseUrl(CHELSA_OFFICIAL_BASE_URL);
    }
  }, []);

  // === Prueba funcional exclusiva de BIO1 (§3) ===
  const runBio1ConnectivityTest = useCallback(async () => {
    probeAbortRef.current?.abort();
    const controller = new AbortController();
    probeAbortRef.current = controller;

    setProbingBio1(true);
    try {
      const targetBase = baseUrl.trim() || CHELSA_OFFICIAL_BASE_URL;
      const overrideExact =
        hostingMode === 'multiband-remote' && multibandRemoteUrl.trim()
          ? multibandRemoteUrl.trim()
          : undefined;

      const probe = await sharedChelsaCogClient.verifyBio1Connectivity(
        targetBase,
        controller.signal,
        overrideExact,
      );
      if (controller.signal.aborted) return;
      setBio1Probe(probe);
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
    } finally {
      if (!controller.signal.aborted) {
        setProbingBio1(false);
      }
    }
  }, [baseUrl, hostingMode, multibandRemoteUrl]);

  // === Consulta de las 19 variables CHELSA COG al cambiar coordenada ===
  useEffect(() => {
    if (!chelsaActive || !isCogHosting) {
      cogAbortRef.current?.abort();
      return;
    }

    cogAbortRef.current?.abort();
    querySeqRef.current += 1;
    const seq = querySeqRef.current;

    const effectiveBase = baseUrl.trim() || CHELSA_OFFICIAL_BASE_URL;

    if (!selectedCoordinates) {
      setChelsaQueryState(createEmptyQueryState(effectiveBase));
      return;
    }

    const controller = new AbortController();
    cogAbortRef.current = controller;

    setChelsaQueryState({
      status: 'loading',
      queryCoords: selectedCoordinates,
      pixel: null,
      completedCount: 0,
      totalCount: 19,
      failedCount: 0,
      activeBioNumbers: [1, 2, 3, 4],
      bands: CHELSA_CATALOG.map((meta) => ({
        meta,
        status: 'pending',
        valueStatus: null,
        rawValue: null,
        value: null,
        noDataTag: null,
        sourceUrl: chelsaURL(meta.bioNumber, effectiveBase),
        readDurationMs: null,
      })),
      readDurationMs: null,
    });

    void (async () => {
      try {
        const res = await sharedChelsaCogClient.extractAll19Variables(selectedCoordinates, {
          baseUrl: effectiveBase,
          signal: controller.signal,
          concurrency: 4,
          onVariableProgress: (bioNumber, bandReading, pixel, completedCount) => {
            if (querySeqRef.current !== seq || controller.signal.aborted) return;
            setChelsaQueryState((prev) => {
              const nextBands = [...prev.bands];
              nextBands[bioNumber - 1] = bandReading;
              const failedCount = nextBands.filter((b) => b.status === 'error').length;
              return {
                ...prev,
                pixel: prev.pixel ?? pixel,
                completedCount,
                failedCount,
                bands: nextBands,
              };
            });
          },
        });

        if (querySeqRef.current !== seq || controller.signal.aborted) return;

        const outOfBounds = res.readings.every((b) => b.status === 'out-of-bounds');
        const failedCount = res.readings.filter((b) => b.status === 'error').length;
        const okCount = res.readings.filter((b) => b.status === 'ok').length;
        const nodataCount = res.readings.filter((b) => b.status === 'nodata').length;

        let finalStatus: ChelsaPointQueryState['status'] = 'ok';
        let errorMessage: string | undefined;

        if (outOfBounds) {
          finalStatus = 'out-of-bounds';
        } else if (okCount === 0 && failedCount === 19) {
          finalStatus = 'error';
          errorMessage =
            res.readings[0]?.errorMessage ||
            'No se pudo recuperar ninguna variable CHELSA 2.1. Verifique la conectividad o configure una URL base alternativa.';
        } else if (okCount === 0 && nodataCount > 0) {
          finalStatus = 'all-nodata';
        }

        setChelsaQueryState({
          status: finalStatus,
          queryCoords: selectedCoordinates,
          pixel: res.pixel,
          completedCount: 19,
          totalCount: 19,
          failedCount,
          activeBioNumbers: [],
          bands: res.readings,
          readDurationMs: res.durationMs,
          errorMessage,
        });
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        if (querySeqRef.current !== seq) return;
        setChelsaQueryState((prev) => ({
          ...prev,
          status: 'error',
          activeBioNumbers: [],
          errorMessage:
            error instanceof Error
              ? error.message
              : 'Error al consultar los archivos COG de CHELSA 2.1.',
        }));
      }
    })();
  }, [chelsaActive, isCogHosting, baseUrl, selectedCoordinates]);

  // === Reintento individual por variable BIO ===
  const retrySingleChelsaVariable = useCallback(
    async (bioNumber: number) => {
      if (!selectedCoordinates || !isCogHosting) return;
      const effectiveBase = baseUrl.trim() || CHELSA_OFFICIAL_BASE_URL;

      setChelsaQueryState((prev) => {
        const nextBands = [...prev.bands];
        nextBands[bioNumber - 1] = {
          ...nextBands[bioNumber - 1],
          status: 'loading',
          errorMessage: undefined,
        };
        return { ...prev, bands: nextBands };
      });

      const reading = await sharedChelsaCogClient.extractSingleVariable(
        bioNumber,
        selectedCoordinates,
        {
          baseUrl: effectiveBase,
          bypassPixelCache: true,
        },
      );

      setChelsaQueryState((prev) => {
        const nextBands = [...prev.bands];
        const { pixel, ...bandOnly } = reading;
        nextBands[bioNumber - 1] = bandOnly;
        const failedCount = nextBands.filter((b) => b.status === 'error').length;
        const okCount = nextBands.filter((b) => b.status === 'ok').length;
        return {
          ...prev,
          status: okCount > 0 ? 'ok' : prev.status,
          pixel: prev.pixel ?? pixel,
          failedCount,
          bands: nextBands,
        };
      });
    },
    [selectedCoordinates, isCogHosting, baseUrl],
  );

  // === Carga de GeoTIFF multibanda para CHELSA (remoto o local) ===
  const loadChelsaMultibandLocal = useCallback(
    async (file: File) => {
      setChelsaMultibandLoading(true);
      setChelsaMultibandError(null);
      try {
        const session = await MultibandCustomRasterSession.fromFileOrUrl({
          source: { type: 'local', file },
          datasetLabel: CHELSA_DATASET_LABEL,
          period: CHELSA_PERIOD,
          scaleProfile: chelsaMultibandScaleProfile,
        });
        chelsaMultibandSessionRef.current?.close();
        chelsaMultibandSessionRef.current = session;
        setChelsaMultibandDiagnostics(session.diagnostics);
        setChelsaMultibandImage(session.getImage());
      } catch (err) {
        setChelsaMultibandError(
          err instanceof Error ? err.message : 'No se pudo cargar el GeoTIFF multibanda CHELSA.',
        );
      } finally {
        setChelsaMultibandLoading(false);
      }
    },
    [chelsaMultibandScaleProfile],
  );

  const connectChelsaMultibandRemote = useCallback(
    async (url: string) => {
      const trimmed = url.trim();
      setMultibandRemoteUrl(trimmed);
      if (!trimmed) return;
      setChelsaMultibandLoading(true);
      setChelsaMultibandError(null);
      try {
        const session = await MultibandCustomRasterSession.fromFileOrUrl({
          source: { type: 'remote', url: trimmed },
          datasetLabel: CHELSA_DATASET_LABEL,
          period: CHELSA_PERIOD,
          scaleProfile: chelsaMultibandScaleProfile,
        });
        chelsaMultibandSessionRef.current?.close();
        chelsaMultibandSessionRef.current = session;
        setChelsaMultibandDiagnostics(session.diagnostics);
        setChelsaMultibandImage(session.getImage());
      } catch (err) {
        setChelsaMultibandError(
          err instanceof Error
            ? err.message
            : 'Error CORS o de lectura al conectar el GeoTIFF multibanda CHELSA.',
        );
      } finally {
        setChelsaMultibandLoading(false);
      }
    },
    [chelsaMultibandScaleProfile],
  );

  const unloadChelsaMultiband = useCallback(() => {
    chelsaMultibandSessionRef.current?.close();
    chelsaMultibandSessionRef.current = null;
    setChelsaMultibandDiagnostics(null);
    setChelsaMultibandImage(null);
    setChelsaMultibandError(null);
    setChelsaMultibandPointResult(EMPTY_CUSTOM_RESULT);
  }, []);

  // Extraer punto de CHELSA multibanda al cambiar coordenada
  useEffect(() => {
    if (!chelsaActive || isCogHosting) return;
    const session = chelsaMultibandSessionRef.current;
    if (!session) {
      setChelsaMultibandPointResult(EMPTY_CUSTOM_RESULT);
      return;
    }
    if (!selectedCoordinates) {
      setChelsaMultibandPointResult({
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

    let cancelled = false;
    setChelsaMultibandPointResult((prev) => ({
      ...prev,
      status: 'loading',
      queryCoords: selectedCoordinates,
    }));
    void session
      .extractPoint(selectedCoordinates)
      .then((res) => {
        if (!cancelled) setChelsaMultibandPointResult(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setChelsaMultibandPointResult({
            status: 'error',
            queryCoords: selectedCoordinates,
            pixel: null,
            readings: [],
            validCount: 0,
            zeroCount: 0,
            noDataCount: 0,
            readDurationMs: null,
            errorMessage:
              err instanceof Error ? err.message : 'Error leyendo el archivo multibanda CHELSA.',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [chelsaActive, isCogHosting, chelsaMultibandDiagnostics, selectedCoordinates]);

  // === Carga de GeoTIFF personalizado (local o remoto) ===
  const loadCustomLocalFile = useCallback(
    async (file: File) => {
      setCustomLoading(true);
      setCustomError(null);
      try {
        const session = await MultibandCustomRasterSession.fromFileOrUrl({
          source: { type: 'local', file },
          datasetLabel: customDatasetName.trim() || 'GeoTIFF personalizado',
          period: customPeriod.trim() || 'Personalizado',
          scaleProfile: customScaleProfile,
          customScale,
          customOffset,
        });
        customSessionRef.current?.close();
        customSessionRef.current = session;
        setCustomDiagnostics(session.diagnostics);
        setCustomImage(session.getImage());
      } catch (err) {
        setCustomError(
          err instanceof Error ? err.message : 'No se pudo cargar el GeoTIFF personalizado.',
        );
      } finally {
        setCustomLoading(false);
      }
    },
    [customDatasetName, customPeriod, customScaleProfile, customScale, customOffset],
  );

  const connectCustomRemoteUrl = useCallback(
    async (url: string) => {
      const trimmed = url.trim();
      setCustomRemoteUrl(trimmed);
      if (!trimmed) return;
      setCustomLoading(true);
      setCustomError(null);
      try {
        const session = await MultibandCustomRasterSession.fromFileOrUrl({
          source: { type: 'remote', url: trimmed },
          datasetLabel: customDatasetName.trim() || 'GeoTIFF personalizado',
          period: customPeriod.trim() || 'Personalizado',
          scaleProfile: customScaleProfile,
          customScale,
          customOffset,
        });
        customSessionRef.current?.close();
        customSessionRef.current = session;
        setCustomDiagnostics(session.diagnostics);
        setCustomImage(session.getImage());
      } catch (err) {
        setCustomError(
          err instanceof Error
            ? err.message
            : 'Error CORS o de red al conectar el GeoTIFF remoto personalizado.',
        );
      } finally {
        setCustomLoading(false);
      }
    },
    [customDatasetName, customPeriod, customScaleProfile, customScale, customOffset],
  );

  const unloadCustomSource = useCallback(() => {
    customSessionRef.current?.close();
    customSessionRef.current = null;
    setCustomDiagnostics(null);
    setCustomImage(null);
    setCustomError(null);
    setCustomPointResult(EMPTY_CUSTOM_RESULT);
  }, []);

  // Extraer punto de GeoTIFF personalizado al cambiar coordenada
  useEffect(() => {
    if (climateSource !== 'custom') return;
    const session = customSessionRef.current;
    if (!session) {
      setCustomPointResult(EMPTY_CUSTOM_RESULT);
      return;
    }
    if (!selectedCoordinates) {
      setCustomPointResult({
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

    let cancelled = false;
    setCustomPointResult((prev) => ({
      ...prev,
      status: 'loading',
      queryCoords: selectedCoordinates,
    }));
    void session
      .extractPoint(selectedCoordinates)
      .then((res) => {
        if (!cancelled) setCustomPointResult(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setCustomPointResult({
            status: 'error',
            queryCoords: selectedCoordinates,
            pixel: null,
            readings: [],
            validCount: 0,
            zeroCount: 0,
            noDataCount: 0,
            readDurationMs: null,
            errorMessage:
              err instanceof Error ? err.message : 'Error leyendo el GeoTIFF personalizado.',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [climateSource, customDiagnostics, selectedCoordinates]);

  const chelsaCogDiagnostics = useMemo(() => {
    const hostingOption = CHELSA_HOSTING_OPTIONS.find((h) => h.id === hostingMode);
    return buildChelsaCogDiagnostics({
      baseUrl: baseUrl.trim() || CHELSA_OFFICIAL_BASE_URL,
      hostingLabel: hostingOption?.label ?? 'CHELSA 2.1 COG',
      probe: bio1Probe,
    });
  }, [hostingMode, baseUrl, bio1Probe]);

  const chelsaPointResult: BioclimPointResult = useMemo(() => {
    if (isCogHosting) {
      return chelsaStateToBioclimPointResult(chelsaQueryState);
    }
    return chelsaMultibandPointResult;
  }, [isCogHosting, chelsaQueryState, chelsaMultibandPointResult]);

  const chelsaDiagnostics: RasterSourceDiagnostics | null = useMemo(() => {
    if (isCogHosting) return chelsaCogDiagnostics;
    return chelsaMultibandDiagnostics;
  }, [isCogHosting, chelsaCogDiagnostics, chelsaMultibandDiagnostics]);

  return {
    // CHELSA
    hostingMode,
    setHostingMode: handleHostingModeChange,
    isCogHosting,
    baseUrl,
    setBaseUrl,
    multibandRemoteUrl,
    setMultibandRemoteUrl,
    chelsaMultibandScaleProfile,
    setChelsaMultibandScaleProfile,
    bio1Probe,
    probingBio1,
    runBio1ConnectivityTest,
    chelsaQueryState,
    chelsaPointResult,
    chelsaDiagnostics,
    chelsaMultibandImage,
    chelsaMultibandLoading,
    chelsaMultibandError,
    loadChelsaMultibandLocal,
    connectChelsaMultibandRemote,
    unloadChelsaMultiband,
    retrySingleChelsaVariable,
    // GeoTIFF personalizado
    customDiagnostics,
    customImage,
    customLoading,
    customError,
    customScaleProfile,
    setCustomScaleProfile,
    customScale,
    setCustomScale,
    customOffset,
    setCustomOffset,
    customRemoteUrl,
    setCustomRemoteUrl,
    customDatasetName,
    setCustomDatasetName,
    customPeriod,
    setCustomPeriod,
    customPointResult,
    loadCustomLocalFile,
    connectCustomRemoteUrl,
    unloadCustomSource,
  };
}
