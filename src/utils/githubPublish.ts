import { BaldCatApp } from '../types';

const GH_REPO_KEY = 'bald_cat_repo_gh_repo_v1';
const GH_BRANCH_KEY = 'bald_cat_repo_gh_branch_v1';
const GH_TOKEN_SESSION_KEY = 'bald_cat_repo_gh_token_session_v1';

export interface GitHubConfig {
  repo: string;
  branch: string;
  token: string;
}

export function loadGitHubConfig(): GitHubConfig {
  try {
    return {
      repo: localStorage.getItem(GH_REPO_KEY) || 'ddenko398-lgtm/ddenko398-lgtm.github.io',
      branch: localStorage.getItem(GH_BRANCH_KEY) || 'main',
      token: sessionStorage.getItem(GH_TOKEN_SESSION_KEY) || '',
    };
  } catch {
    return {
      repo: 'ddenko398-lgtm/ddenko398-lgtm.github.io',
      branch: 'main',
      token: '',
    };
  }
}

export function saveGitHubSession(cfg: GitHubConfig): void {
  try {
    localStorage.setItem(GH_REPO_KEY, cfg.repo.trim());
    localStorage.setItem(GH_BRANCH_KEY, cfg.branch.trim() || 'main');
    if (cfg.token.trim()) {
      sessionStorage.setItem(GH_TOKEN_SESSION_KEY, cfg.token.trim());
    } else {
      sessionStorage.removeItem(GH_TOKEN_SESSION_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearGitHubSession(): void {
  try {
    sessionStorage.removeItem(GH_TOKEN_SESSION_KEY);
  } catch {
    // Ignore
  }
}

export function isGitHubOwnerUnlocked(): boolean {
  try {
    return Boolean(sessionStorage.getItem(GH_TOKEN_SESSION_KEY));
  } catch {
    return false;
  }
}

export async function verifyGitHubOwnerToken(
  repo: string,
  token: string
): Promise<void> {
  const cleanRepo = repo.trim();
  const cleanToken = token.trim();
  if (!cleanRepo.includes('/')) {
    throw new Error('Repository must be formatted as username/repo.');
  }
  if (!cleanToken) {
    throw new Error('Enter your GitHub Personal Access Token.');
  }

  const res = await fetch(`https://api.github.com/repos/${cleanRepo}`, {
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${cleanToken}`,
      Accept: 'application/vnd.github+json',
    },
  });

  if (res.status === 401) {
    throw new Error('Invalid GitHub token (401 Bad credentials).');
  }
  if (!res.ok) {
    throw new Error(`Could not verify repository access (${res.status}).`);
  }

  const data = (await res.json()) as {
    permissions?: {
      admin?: boolean;
      maintain?: boolean;
      push?: boolean;
    };
  };

  const canPush = Boolean(
    data.permissions?.push || data.permissions?.maintain || data.permissions?.admin
  );
  if (!canPush) {
    throw new Error('This token does not have write (push) access to this repository.');
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

function stringToBase64(text: string): string {
  return bytesToBase64(new TextEncoder().encode(text));
}

function base64ToString(b64: string): string {
  const cleaned = b64.replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

interface GitHubFileResponse {
  sha: string;
  content?: string;
}

function encodeContentsPath(path: string): string {
  return encodeURIComponent(path).replace(/%2F/g, '/');
}

async function getGitHubFile(
  repo: string,
  branch: string,
  token: string,
  path: string
): Promise<GitHubFileResponse | null> {
  const bust = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const res = await fetch(
    `https://api.github.com/repos/${repo}/contents/${encodeContentsPath(path)}?ref=${encodeURIComponent(branch)}&_ts=${bust}`,
    {
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
      },
    }
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GitHub read failed (${res.status}): ${errText}`);
  }
  return (await res.json()) as GitHubFileResponse;
}

async function putGitHubFile(
  repo: string,
  branch: string,
  token: string,
  path: string,
  contentBase64: string,
  message: string,
  sha?: string
): Promise<Response> {
  const body: Record<string, string> = {
    message,
    content: contentBase64,
    branch,
  };
  if (sha) {
    body.sha = sha;
  }

  return fetch(
    `https://api.github.com/repos/${repo}/contents/${encodeContentsPath(path)}`,
    {
      method: 'PUT',
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );
}

async function putGitHubFileWithRetry(
  repo: string,
  branch: string,
  token: string,
  path: string,
  contentBase64: string,
  message: string,
  initialSha?: string
): Promise<void> {
  let sha = initialSha;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await putGitHubFile(
      repo,
      branch,
      token,
      path,
      contentBase64,
      message,
      sha
    );
    if (res.ok) return;

    if (res.status === 409 && attempt < 3) {
      const fresh = await getGitHubFile(repo, branch, token, path);
      sha = fresh?.sha;
      continue;
    }

    const errText = await res.text();
    throw new Error(`GitHub upload failed (${res.status}): ${errText}`);
  }
}

async function deleteGitHubFileWithRetry(
  repo: string,
  branch: string,
  token: string,
  path: string,
  message: string,
  initialSha: string
): Promise<void> {
  let sha: string | undefined = initialSha;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (!sha) return;
    const res = await fetch(
      `https://api.github.com/repos/${repo}/contents/${encodeContentsPath(path)}`,
      {
        method: 'DELETE',
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message,
          sha,
          branch,
        }),
      }
    );
    if (res.status === 404 || res.ok) return;

    if (res.status === 409 && attempt < 3) {
      const fresh = await getGitHubFile(repo, branch, token, path);
      sha = fresh?.sha;
      continue;
    }

    const errText = await res.text();
    throw new Error(`GitHub delete failed (${res.status}): ${errText}`);
  }
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildRssXml(apps: BaldCatApp[], repo: string): string {
  const owner = repo.split('/')[0] || 'ddenko398-lgtm';
  const baseUrl = `https://${owner}.github.io`;
  const itemsXml = apps
    .map((app) => {
      const link = app.downloadUrl ? `${baseUrl}${app.downloadUrl}` : `${baseUrl}/`;
      return `    <item>
      <title>${escapeXml(app.name)} (${escapeXml(app.zipName)})</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="false">${escapeXml(app.id)}</guid>
      <pubDate>${new Date(`${app.addedDate}T12:00:00Z`).toUTCString()}</pubDate>
      <description>${escapeXml(app.description)} (${app.sizeMB.toFixed(2)} MB)</description>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Bald Cat Repository</title>
    <link>${escapeXml(baseUrl)}/</link>
    <description>Bald Cat software archive. Windows apps and downloads.</description>
    <language>en-us</language>
${itemsXml}
  </channel>
</rss>
`;
}

export function sanitizeArchiveFilename(filename: string): string {
  return filename.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function parseAppsManifest(file: GitHubFileResponse | null): BaldCatApp[] {
  if (!file?.content) return [];
  try {
    const parsed = JSON.parse(base64ToString(file.content));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function publishAppToGitHub(
  cfg: GitHubConfig,
  newApp: BaldCatApp,
  file: File
): Promise<BaldCatApp[]> {
  const repo = cfg.repo.trim();
  const branch = cfg.branch.trim() || 'main';
  const token = cfg.token.trim();

  if (!repo.includes('/')) {
    throw new Error('Repository must be formatted as username/repo.');
  }
  if (!token) {
    throw new Error('GitHub token is required.');
  }
  if (file.size > 24 * 1024 * 1024) {
    throw new Error('File exceeds 24 MB GitHub API upload limit.');
  }

  const safeFilename = sanitizeArchiveFilename(file.name);
  const filePath = `downloads/${safeFilename}`;
  const fileBytes = new Uint8Array(await file.arrayBuffer());
  const existingBinary = await getGitHubFile(repo, branch, token, filePath);

  await putGitHubFileWithRetry(
    repo,
    branch,
    token,
    filePath,
    bytesToBase64(fileBytes),
    `Publish ${newApp.name} (${safeFilename})`,
    existingBinary?.sha
  );

  const publishedEntry: BaldCatApp = {
    ...newApp,
    zipName: safeFilename,
    downloadUrl: `/downloads/${safeFilename}`,
    hasFile: true,
  };

  let nextApps: BaldCatApp[] = [publishedEntry];
  for (let attempt = 0; attempt < 4; attempt++) {
    const existingManifest = await getGitHubFile(repo, branch, token, 'apps.json');
    const currentApps = parseAppsManifest(existingManifest);
    nextApps = [
      publishedEntry,
      ...currentApps.filter((a) => a.id !== publishedEntry.id && a.zipName !== safeFilename),
    ];

    const res = await putGitHubFile(
      repo,
      branch,
      token,
      'apps.json',
      stringToBase64(JSON.stringify(nextApps, null, 2) + '\n'),
      `Update apps.json for ${newApp.name}`,
      existingManifest?.sha
    );

    if (res.ok) break;
    if (res.status === 409 && attempt < 3) continue;

    const errText = await res.text();
    throw new Error(`GitHub upload failed (${res.status}): ${errText}`);
  }

  const existingRss = await getGitHubFile(repo, branch, token, 'rss.xml');
  await putGitHubFileWithRetry(
    repo,
    branch,
    token,
    'rss.xml',
    stringToBase64(buildRssXml(nextApps, repo)),
    `Update rss.xml for ${newApp.name}`,
    existingRss?.sha
  );

  return nextApps;
}

export async function deleteAppFromGitHub(
  cfg: GitHubConfig,
  appToDelete: BaldCatApp
): Promise<BaldCatApp[] | null> {
  const repo = cfg.repo.trim();
  const branch = cfg.branch.trim() || 'main';
  const token = cfg.token.trim();
  if (!token || !repo.includes('/')) return null;

  let nextApps: BaldCatApp[] | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const existingManifest = await getGitHubFile(repo, branch, token, 'apps.json');
    if (!existingManifest?.content) return null;

    const currentApps = parseAppsManifest(existingManifest);
    nextApps = currentApps.filter(
      (a) => a.id !== appToDelete.id && a.zipName !== appToDelete.zipName
    );

    const res = await putGitHubFile(
      repo,
      branch,
      token,
      'apps.json',
      stringToBase64(JSON.stringify(nextApps, null, 2) + '\n'),
      `Remove ${appToDelete.name} from apps.json`,
      existingManifest.sha
    );

    if (res.ok) break;
    if (res.status === 409 && attempt < 3) continue;

    const errText = await res.text();
    throw new Error(`GitHub upload failed (${res.status}): ${errText}`);
  }

  if (!nextApps) return null;

  const existingRss = await getGitHubFile(repo, branch, token, 'rss.xml');
  await putGitHubFileWithRetry(
    repo,
    branch,
    token,
    'rss.xml',
    stringToBase64(buildRssXml(nextApps, repo)),
    `Update rss.xml after removing ${appToDelete.name}`,
    existingRss?.sha
  );

  if (appToDelete.downloadUrl?.startsWith('/downloads/')) {
    const filePath = appToDelete.downloadUrl.slice(1);
    const binaryMeta = await getGitHubFile(repo, branch, token, filePath);
    if (binaryMeta?.sha) {
      await deleteGitHubFileWithRetry(
        repo,
        branch,
        token,
        filePath,
        `Remove ${filePath}`,
        binaryMeta.sha
      );
    }
  }

  return nextApps;
}
