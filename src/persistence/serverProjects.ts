import type { SavedProjectRecord } from '@/types';
import { getCyclesApiKey, getCyclesServerUrl } from '@/exports/cyclesRenderClient';

function resolveProjectApiBase(): { serverUrl: string; headers: Record<string, string> } | null {
  if (typeof window === 'undefined' || 'happyDOM' in window) return null;
  const rawUrl = getCyclesServerUrl();
  if (!rawUrl) return null;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const apiKey = getCyclesApiKey();
  if (apiKey.trim()) {
    headers['X-API-Key'] = apiKey.trim();
  }
  return { serverUrl: rawUrl, headers };
}

export async function fetchServerProjects(): Promise<SavedProjectRecord[] | null> {
  const cfg = resolveProjectApiBase();
  if (!cfg) return null;
  try {
    const res = await fetch(`${cfg.serverUrl}/api/projects`, {
      method: 'GET',
      headers: cfg.headers,
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { projects?: SavedProjectRecord[] };
    return Array.isArray(data.projects) ? data.projects : null;
  } catch {
    return null;
  }
}

export async function fetchServerProject(id: string): Promise<SavedProjectRecord | null> {
  const cfg = resolveProjectApiBase();
  if (!cfg) return null;
  try {
    const res = await fetch(`${cfg.serverUrl}/api/projects/${encodeURIComponent(id)}`, {
      method: 'GET',
      headers: cfg.headers,
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { project?: SavedProjectRecord };
    return data.project?.id && data.project?.document ? data.project : null;
  } catch {
    return null;
  }
}

export async function pushProjectToServer(record: SavedProjectRecord): Promise<boolean> {
  const cfg = resolveProjectApiBase();
  if (!cfg) return false;
  try {
    const res = await fetch(`${cfg.serverUrl}/api/projects/${encodeURIComponent(record.id)}`, {
      method: 'PUT',
      headers: cfg.headers,
      body: JSON.stringify(record),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteServerProject(id: string): Promise<boolean> {
  const cfg = resolveProjectApiBase();
  if (!cfg) return false;
  try {
    const res = await fetch(`${cfg.serverUrl}/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: cfg.headers,
      signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
