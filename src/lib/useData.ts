import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchFallbackSnapshot,
  fetchLiveDataset,
  readCache,
  writeCache,
} from './api';
import type { CoreDataset, Snapshot } from './types';

export type DataSource = 'live' | 'fallback';

export interface DataState {
  dataset: CoreDataset | null;
  images: Record<string, string>;
  fetchedAt: string | null;
  source: DataSource | null;
  /** true while a live wiki request is in flight */
  refreshing: boolean;
  /** true only during the very first load, when there is nothing to show yet */
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useData(): DataState {
  const [dataset, setDataset] = useState<CoreDataset | null>(null);
  const [images, setImages] = useState<Record<string, string>>({});
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [source, setSource] = useState<DataSource | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const imagesRef = useRef<Record<string, string>>({});
  const datasetRef = useRef<CoreDataset | null>(null);
  const stampRef = useRef<string | null>(null);
  const sourceRef = useRef<DataSource | null>(null);
  const hasDataRef = useRef(false);
  const snapshotRef = useRef<Promise<Snapshot | null> | null>(null);
  const liveAbortRef = useRef<AbortController | null>(null);

  const loadSnapshot = useCallback((): Promise<Snapshot | null> => {
    if (!snapshotRef.current) {
      snapshotRef.current = fetchFallbackSnapshot().catch(() => null);
    }
    return snapshotRef.current;
  }, []);

  const persist = useCallback(() => {
    if (!datasetRef.current || !stampRef.current || !sourceRef.current) return;
    writeCache({
      dataset: datasetRef.current,
      images: imagesRef.current,
      fetchedAt: stampRef.current,
      source: sourceRef.current,
    });
  }, []);

  const mergeImages = useCallback(
    (incoming: Record<string, string> | undefined) => {
      if (!incoming || Object.keys(incoming).length === 0) return;
      const merged = { ...incoming, ...imagesRef.current };
      imagesRef.current = merged;
      setImages(merged);
    },
    [],
  );

  const applyData = useCallback(
    (next: CoreDataset, stamp: string, nextSource: DataSource, nextImages?: Record<string, string>) => {
      hasDataRef.current = true;
      datasetRef.current = next;
      stampRef.current = stamp;
      sourceRef.current = nextSource;
      if (nextImages) mergeImages(nextImages);
      setDataset(next);
      setFetchedAt(stamp);
      setSource(nextSource);
      setLoading(false);
    },
    [mergeImages],
  );

  const runLiveRefresh = useCallback(async () => {
    liveAbortRef.current?.abort();
    const controller = new AbortController();
    liveAbortRef.current = controller;
    setRefreshing(true);
    setError(null);
    try {
      const { dataset: fresh, fetchedAt: stamp } = await fetchLiveDataset(controller.signal);
      if (controller.signal.aborted) return;
      // Make sure the bundled image map is merged before persisting the fresh dataset.
      const snapshot = await loadSnapshot();
      if (controller.signal.aborted) return;
      if (snapshot) mergeImages(snapshot.images);
      applyData(fresh, stamp, 'live');
      persist();
    } catch (err) {
      if (controller.signal.aborted) return;
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      if (!hasDataRef.current) {
        // No cache and the wiki is unreachable: try the bundled snapshot.
        const snap = await loadSnapshot();
        if (controller.signal.aborted) return;
        if (snap) {
          applyData(
            { units: snap.units, relics: snap.relics, tags: snap.tags },
            snap.generatedAt,
            'fallback',
            snap.images,
          );
        }
      }
    } finally {
      if (!controller.signal.aborted) {
        setRefreshing(false);
        setLoading(false);
      }
    }
  }, [applyData, loadSnapshot, mergeImages, persist]);

  const refresh = useCallback(() => {
    void runLiveRefresh();
  }, [runLiveRefresh]);

  useEffect(() => {
    let cancelled = false;
    const cached = readCache();

    // If nothing usable is cached, show the bundled snapshot while the live
    // wiki request is already running (it still wins when it arrives).
    const snapshotReady = loadSnapshot().then((snap) => {
      if (cancelled || !snap) return;
      if (!hasDataRef.current) {
        applyData(
          { units: snap.units, relics: snap.relics, tags: snap.tags },
          snap.generatedAt,
          'fallback',
          snap.images,
        );
      } else {
        mergeImages(snap.images);
      }
    });

    if (cached) {
      applyData(cached.dataset, cached.fetchedAt, cached.source, cached.images);
    }

    // Fresh wiki data is requested on every page visit.
    void (async () => {
      await snapshotReady;
      if (!cancelled) void runLiveRefresh();
    })();

    return () => {
      cancelled = true;
      liveAbortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { dataset, images, fetchedAt, source, refreshing, loading, error, refresh };
}
