import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as api from '../api';
import { fileJobs, mergeJobs, supported, type Job, type NoteNode } from '../model';
import { runParallel, workerLimit } from '../parallel';

const message = (error: unknown) => String(error);
const maxWorkers = workerLimit(navigator.hardwareConcurrency || 1);

/** Owns source selection, notebook discovery and the bounded conversion queue. */
export function useWorkspace() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [nodes, setNodes] = useState<NoteNode[]>([]);
  const [os, setOs] = useState('');
  const [output, setOutput] = useState('');
  const [hover, setHover] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [connected, setConnected] = useState(false);
  const [connectError, setConnectError] = useState('');
  const [resolving, setResolving] = useState(false);
  const [notice, setNotice] = useState('');
  const [workers, setWorkers] = useState(Math.min(4, maxWorkers));
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [elapsed, setElapsed] = useState<number | null>(null);

  // Synchronous guards also protect callbacks from the native drop listener.
  const busyRef = useRef(false);
  const resolvingRef = useRef(false);
  const loadingRef = useRef(false);
  const osRef = useRef('');

  const add = useCallback((incoming: Job[]) => {
    if (!busyRef.current) setJobs(previous => mergeJobs(previous, incoming));
  }, []);

  const addPaths = useCallback((paths: string[]) => {
    if (busyRef.current || resolvingRef.current) return;
    const skipped = paths.filter(path => !supported(path)).length;
    setNotice(skipped ? `Skipped ${skipped} unsupported item(s). Choose .one, .onetoc2 or .onepkg files.` : '');
    add(fileJobs(paths, osRef.current === 'windows'));
  }, [add]);

  useEffect(() => {
    if (!api.desktop) return;
    let disposed = false;
    let stop: (() => void) | undefined;
    api.platform().then(value => {
      if (disposed) return;
      osRef.current = value;
      setOs(value);
    }).catch(error => { if (!disposed) setNotice(message(error)); });
    api.watchDrop(addPaths, setHover).then(unlisten => {
      if (disposed) unlisten();
      else stop = unlisten;
    }).catch(error => {
      if (!disposed) setNotice(`Drag and drop unavailable: ${message(error)}`);
    });
    return () => { disposed = true; stop?.(); };
  }, [addPaths]);

  async function browse() {
    try { addPaths(await api.pickFiles()); }
    catch (error) { setNotice(message(error)); }
  }

  async function chooseOutput() {
    try {
      const folder = await api.pickFolder();
      if (folder && !busyRef.current) setOutput(folder);
    } catch (error) { setNotice(message(error)); }
  }

  async function connect() {
    if (!api.desktop || osRef.current !== 'windows' || busyRef.current || resolvingRef.current || loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setConnectError('');
    try {
      setNodes(await api.hierarchy());
      setConnected(true);
    } catch (error) {
      setNodes([]);
      setConnected(false);
      setConnectError(message(error));
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }

  // Resolve only selected page identities; never request page content from OneNote.
  async function addLive(incoming: Job[]) {
    if (busyRef.current || resolvingRef.current || loadingRef.current) return;
    resolvingRef.current = true;
    setResolving(true);
    const ready: Job[] = [];
    const errors: string[] = [];
    try {
      for (const job of incoming) {
        if (job.source.type === 'onenote' && job.source.kind === 'page') {
          try {
            const pageGuid = await api.resolvePageGuid(job.source.id);
            ready.push({ ...job, source: { ...job.source, pageGuid } });
          } catch (error) { errors.push(`${job.name}: ${message(error)}`); }
        } else ready.push(job);
      }
      add(ready);
      setNotice(errors.length ? `Could not add ${errors.length} page(s): ${errors.join(' | ')}` : '');
    } finally {
      resolvingRef.current = false;
      setResolving(false);
    }
  }

  async function reveal(path: string) {
    try { await api.reveal(path); }
    catch (error) { setNotice(message(error)); }
  }

  function remove(key: string) {
    if (!busyRef.current && !resolvingRef.current) setJobs(previous => previous.filter(job => job.key !== key));
  }

  function clear() {
    if (!busyRef.current && !resolvingRef.current) {
      setJobs([]);
      setNotice('');
      setElapsed(null);
    }
  }

  const queued = useMemo(() => new Set(jobs.map(job => job.key)), [jobs]);
  const pending = jobs.filter(job => job.status === 'ready' || job.status === 'error');
  const completed = jobs.filter(job => job.status === 'done').length;
  const active = jobs.filter(job => job.status === 'running').length;
  const locked = busy || resolving;
  const canExport = api.desktop && !locked && !loading && !!output.trim() && pending.length > 0;

  function patch(key: string, changes: Partial<Job>) {
    setJobs(previous => previous.map(job => job.key === key ? { ...job, ...changes } : job));
  }

  async function run() {
    if (!canExport || busyRef.current || resolvingRef.current || loadingRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setNotice('');
    setElapsed(null);
    const started = performance.now();
    setProgress({ done: 0, total: pending.length });
    try {
      const results = await runParallel(pending, workers, job => {
        patch(job.key, { status: 'running', error: undefined, result: undefined });
        return api.convert(job.source, output);
      }, (job, result) => {
        patch(job.key, result.status === 'fulfilled'
          ? { status: 'done', result: result.value }
          : { status: 'error', error: message(result.reason) });
        setProgress(previous => ({ ...previous, done: previous.done + 1 }));
      });
      const failures = results.filter(result => result.status === 'rejected').length;
      const seconds = (performance.now() - started) / 1000;
      setElapsed(seconds);
      setNotice(`${pending.length - failures} exported${failures ? `, ${failures} failed — see queue for details` : ' successfully'} in ${seconds.toFixed(2)} s.`);
    } catch (error) {
      setNotice(message(error));
      setJobs(previous => previous.map(job => job.status === 'running'
        ? { ...job, status: 'error', error: 'Conversion interrupted.' } : job));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return {
    jobs, nodes, os, output, setOutput, hover, busy, loading, connected, connectError,
    resolving, notice, setNotice, workers, setWorkers, maxWorkers, progress, elapsed,
    queued, pendingCount: pending.length, completed, active, locked, canExport,
    browse, chooseOutput, connect, addLive, reveal, remove, clear, run,
  };
}
