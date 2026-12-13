import React, { useEffect, useState } from 'react';
import { FileDownloadDialog } from './components/FileDownloadDialog';
import { PublishAppView } from './components/PublishAppView';
import {
  CommentsIcon,
  ComputerIcon,
  DownloadGlobeIcon,
  EarthGlobeIcon,
  FolderIcon,
  HourglassWindowIcon,
  LockIcon,
  SpeakerIcon,
} from './components/RetroIcons';
import { WinProgressBar } from './components/WinProgressBar';
import { ActiveTab, BaldCatApp, RepoComment } from './types';
import {
  COMMENT_BODY_MAX,
  COMMENT_NAME_MAX,
  createCommentInFirestore,
  deleteAppDownloadCount,
  deleteCommentInFirestore,
  incrementAppDownloadCount,
  isReservedDennName,
  recordAndFetchVisitorCount,
  signInOwnerWithGoogle,
  signOutOwnerAuth,
  subscribeToAppDownloads,
  subscribeToComments,
  subscribeToOwnerAuth,
  toSafeAppStatId,
} from './firebase';
import {
  clearGitHubSession,
  deleteAppFromGitHub,
  isGitHubOwnerUnlocked,
  loadGitHubConfig,
  saveGitHubSession,
  verifyGitHubOwnerToken,
} from './utils/githubPublish';
import {
  deleteCustomArchiveFile,
  loadApps,
  loadComments,
  saveApps,
} from './utils/storage';
import {
  isSfxEnabled,
  playWin98Sfx,
  preloadWin98Sfx,
  setSfxEnabled,
} from './utils/win98Sfx';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('apps');
  const [apps, setApps] = useState<BaldCatApp[]>(() => loadApps());
  const [comments, setComments] = useState<RepoComment[]>(() => loadComments());

  // Secret owner access state (verified against GitHub repository write access)
  const initialGh = loadGitHubConfig();
  const [ownerUnlocked, setOwnerUnlocked] = useState<boolean>(() => isGitHubOwnerUnlocked());
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authRepo, setAuthRepo] = useState(initialGh.repo);
  const [authBranch, setAuthBranch] = useState(initialGh.branch);
  const [authToken, setAuthToken] = useState('');
  const [authError, setAuthError] = useState('');
  const [isVerifyingAuth, setIsVerifyingAuth] = useState(false);
  const [iconClicks, setIconClicks] = useState(0);

  // Bald cat tab slow loader state
  const [catLoadingPct, setCatLoadingPct] = useState(0);
  const [catLoaded, setCatLoaded] = useState(false);

  // Download & publish feedback
  const [archiveNotice, setArchiveNotice] = useState<string>('');
  const [activeDownloadApp, setActiveDownloadApp] = useState<BaldCatApp | null>(null);
  const [downloadCounts, setDownloadCounts] = useState<Record<string, number>>({});
  const [downloadsLoaded, setDownloadsLoaded] = useState(false);

  // Comments form & Firestore live comments
  const [seedComments, setSeedComments] = useState<RepoComment[]>(() => loadComments());
  const [liveComments, setLiveComments] = useState<RepoComment[]>([]);
  const [firebaseOwnerVerified, setFirebaseOwnerVerified] = useState(false);
  const [commentName, setCommentName] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [commentStatus, setCommentStatus] = useState('');
  const [isPostingComment, setIsPostingComment] = useState(false);
  const [visitorCount, setVisitorCount] = useState<number | null>(null);
  const [sfxEnabled, setSfxEnabledState] = useState<boolean>(() => isSfxEnabled());

  // Load shared apps.json and seed comments.json hosted in the repository
  useEffect(() => {
    let cancelled = false;

    async function loadSharedManifests() {
      try {
        const res = await fetch(`/apps.json?t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const remoteApps = (await res.json()) as BaldCatApp[];
          if (!cancelled && Array.isArray(remoteApps)) {
            const now = Date.now();
            let pendingMap: Record<string, number> = {};
            let deletedMap: Record<string, number> = {};
            try {
              pendingMap = JSON.parse(localStorage.getItem('bald_cat_pending_apps') || '{}');
            } catch {
              pendingMap = {};
            }
            try {
              deletedMap = JSON.parse(localStorage.getItem('bald_cat_deleted_apps') || '{}');
            } catch {
              deletedMap = {};
            }

            const visibleRemoteApps = remoteApps.filter((a) => {
              const delTs = deletedMap[a.id];
              return !(typeof delTs === 'number' && now - delTs < 5 * 60 * 1000);
            });

            setApps((prev) => {
              const remoteIds = new Set(visibleRemoteApps.map((a) => a.id));
              const stillPending = prev.filter((a) => {
                const delTs = deletedMap[a.id];
                if (typeof delTs === 'number' && now - delTs < 5 * 60 * 1000) return false;
                if (remoteIds.has(a.id)) return false;
                if (!a.downloadUrl) return true;
                const ts = pendingMap[a.id];
                return typeof ts === 'number' && now - ts < 5 * 60 * 1000;
              });
              const merged = [...stillPending, ...visibleRemoteApps];
              saveApps(merged);
              return merged;
            });
          }
        }
      } catch {
        // Fallback to localStorage cache
      }

      try {
        const res = await fetch(`/comments.json?t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const remoteComments = (await res.json()) as RepoComment[];
          if (!cancelled && Array.isArray(remoteComments)) {
            setSeedComments(remoteComments);
          }
        }
      } catch {
        // Fallback to default seed comment
      }
    }

    loadSharedManifests();
    return () => {
      cancelled = true;
    };
  }, []);

  // Subscribe to live Firestore comments and owner Firebase Auth status
  useEffect(() => {
    const unsubComments = subscribeToComments(
      (items) => {
        setLiveComments(items);
      },
      () => {
        setCommentStatus('Could not load live comments right now.');
      }
    );
    const unsubAuth = subscribeToOwnerAuth((verified) => {
      setFirebaseOwnerVerified(verified);
    });
    const unsubDownloads = subscribeToAppDownloads((counts) => {
      setDownloadCounts(counts);
      setDownloadsLoaded(true);
    });
    recordAndFetchVisitorCount().then((count) => {
      if (count !== null) {
        setVisitorCount(count);
      }
    });
    return () => {
      unsubComments();
      unsubAuth();
      unsubDownloads();
    };
  }, []);

  // Preload real Windows 98 WAV files & play click sound on .win-btn presses
  useEffect(() => {
    preloadWin98Sfx();

    const onDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest('button.win-btn') as HTMLButtonElement | null;
      if (!btn || btn.disabled || btn.dataset.sfx === 'none') return;
      playWin98Sfx('click');
    };

    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  const handleToggleSfx = () => {
    const next = !sfxEnabled;
    setSfxEnabledState(next);
    setSfxEnabled(next);
    if (next) {
      playWin98Sfx('click', true);
    }
  };

  const openOwnerPrompt = () => {
    if (isGitHubOwnerUnlocked()) {
      setOwnerUnlocked(true);
      setActiveTab('publish');
      return;
    }
    const cfg = loadGitHubConfig();
    setAuthRepo(cfg.repo);
    setAuthBranch(cfg.branch);
    setAuthToken('');
    setAuthError('');
    setShowAuthModal(true);
    playWin98Sfx('popup');
  };

  // Open secret publish gate via #publish URL hash or Ctrl+Shift+P
  useEffect(() => {
    const checkHash = () => {
      if (window.location.hash === '#publish') {
        openOwnerPrompt();
      }
    };

    checkHash();
    window.addEventListener('hashchange', checkHash);

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        openOwnerPrompt();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('hashchange', checkHash);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // Run slow loading sequence whenever switching to "Bald cat" tab
  useEffect(() => {
    if (activeTab !== 'baldcat') return;
    setCatLoaded(false);
    setCatLoadingPct(0);

    let pct = 0;
    const timer = window.setInterval(() => {
      pct += 5;
      if (pct >= 100) {
        window.clearInterval(timer);
        setCatLoadingPct(100);
        setCatLoaded(true);
        return;
      }
      setCatLoadingPct(pct);
    }, 90);

    return () => window.clearInterval(timer);
  }, [activeTab]);

  const handleHeaderIconClick = () => {
    const next = iconClicks + 1;
    if (next >= 5) {
      setIconClicks(0);
      openOwnerPrompt();
    } else {
      setIconClicks(next);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setIsVerifyingAuth(true);

    try {
      await verifyGitHubOwnerToken(authRepo, authToken);
      saveGitHubSession({
        repo: authRepo,
        branch: authBranch,
        token: authToken,
      });
      setOwnerUnlocked(true);
      setShowAuthModal(false);
      setAuthToken('');
      setActiveTab('publish');
    } catch (err) {
      playWin98Sfx('error');
      setAuthError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setIsVerifyingAuth(false);
    }
  };

  const handleLockPublish = () => {
    clearGitHubSession();
    signOutOwnerAuth();
    setOwnerUnlocked(false);
    setActiveTab('apps');
    if (window.location.hash === '#publish') {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };

  const handleDownloadApp = (app: BaldCatApp) => {
    setArchiveNotice('');
    setActiveDownloadApp(app);
  };

  const handleDownloadComplete = (app: BaldCatApp, blob: Blob) => {
    playWin98Sfx('complete');
    triggerDownload(blob, app.zipName);
    setActiveDownloadApp(null);
    incrementAppDownloadCount(app.id);
  };

  const handlePublishApp = (newApp: BaldCatApp, syncedApps: BaldCatApp[]) => {
    try {
      const pending = JSON.parse(localStorage.getItem('bald_cat_pending_apps') || '{}');
      pending[newApp.id] = Date.now();
      localStorage.setItem('bald_cat_pending_apps', JSON.stringify(pending));
    } catch {
      // Ignore
    }
    setApps(syncedApps);
    saveApps(syncedApps);
    setActiveTab('apps');
    setArchiveNotice(
      `Published ${newApp.name} to GitHub. Visitors will see it once GitHub Pages finishes updating (~1 min).`
    );
  };

  const handleDeleteApp = async (app: BaldCatApp) => {
    if (!ownerUnlocked) return;
    const ghConfig = loadGitHubConfig();
    if (!ghConfig.token) return;

    setArchiveNotice(`Removing ${app.name} from GitHub...`);
    try {
      const synced = await deleteAppFromGitHub(ghConfig, app);
      if (synced) {
        try {
          const deletedMap = JSON.parse(localStorage.getItem('bald_cat_deleted_apps') || '{}');
          deletedMap[app.id] = Date.now();
          localStorage.setItem('bald_cat_deleted_apps', JSON.stringify(deletedMap));
        } catch {
          // Ignore
        }
        setApps(synced);
        saveApps(synced);
        await deleteCustomArchiveFile(app.id);
        await deleteAppDownloadCount(app.id);
        setArchiveNotice(`Removed ${app.name} from GitHub. Visitors will see the update in ~1 min.`);
      }
    } catch (err) {
      setArchiveNotice(err instanceof Error ? err.message : 'GitHub delete failed.');
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanBody = commentBody.trim();
    if (!cleanBody) {
      setCommentStatus('Please enter a comment.');
      return;
    }

    if (isReservedDennName(commentName)) {
      if (!ownerUnlocked) {
        setCommentStatus('The username "Denn" is reserved for the repository owner.');
        return;
      }
      if (!firebaseOwnerVerified) {
        setIsPostingComment(true);
        setCommentStatus('Verifying owner account...');
        try {
          await signInOwnerWithGoogle();
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          setCommentStatus(
            msg.includes('unauthorized-domain')
              ? `Add ${window.location.hostname} to Firebase Console → Authentication → Settings → Authorized domains.`
              : msg
          );
          setIsPostingComment(false);
          return;
        }
      }
    }

    setIsPostingComment(true);
    setCommentStatus('Posting...');
    try {
      await createCommentInFirestore(commentName, cleanBody);
      setCommentName('');
      setCommentBody('');
      setCommentStatus('Comment posted.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setCommentStatus(
        msg.includes('Please enter') || msg.includes('reserved')
          ? msg
          : 'Could not post comment. Try again.'
      );
    } finally {
      setIsPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!ownerUnlocked || !firebaseOwnerVerified) return;
    try {
      await deleteCommentInFirestore(commentId);
    } catch {
      setCommentStatus('Could not delete comment.');
    }
  };

  const liveIds = new Set(liveComments.map((c) => c.id));
  const displayedComments = [
    ...liveComments,
    ...seedComments.filter((c) => !liveIds.has(c.id)),
  ];

  const totalMB = apps.reduce((sum, item) => sum + item.sizeMB, 0);

  return (
    <div className="min-h-screen bg-[#e4e4e4] text-[#111111]">
      <main className="max-w-[900px] mx-auto px-6 py-10">
        {/* Top Site Header */}
        <header className="pb-3 border-b-2 border-[#111111] flex items-center gap-3">
          <button
            type="button"
            onClick={handleHeaderIconClick}
            className="p-0 bg-transparent border-0 cursor-default"
            aria-label="Bald Cat Repository"
          >
            <ComputerIcon size={30} />
          </button>
          <h1 className="font-retro-mono font-bold text-[24px] sm:text-[26px] tracking-wide uppercase text-[#111111] leading-none">
            BALD CAT REPOSITORY
          </h1>
        </header>

        {/* Navigation Toolbar */}
        <nav
          aria-label="Repository sections"
          className="py-3 border-b border-[#999999] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('apps')}
              className={`win-btn ${activeTab === 'apps' ? 'win-btn-active font-bold' : ''}`}
            >
              <FolderIcon size={15} />
              <span>Apps</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('baldcat')}
              className={`win-btn ${activeTab === 'baldcat' ? 'win-btn-active font-bold' : ''}`}
            >
              <EarthGlobeIcon size={15} />
              <span>Bald cat</span>
            </button>
            {ownerUnlocked && (
              <button
                type="button"
                onClick={() => setActiveTab('publish')}
                className={`win-btn ${activeTab === 'publish' ? 'win-btn-active font-bold' : ''}`}
              >
                <LockIcon size={14} />
                <span>Publish app</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <span className="font-retro-mono text-[12px] text-[#333333] tabular-nums">
              {apps.length} {apps.length === 1 ? 'app' : 'apps'} / Windows
            </span>
            <button
              type="button"
              data-sfx="none"
              onClick={handleToggleSfx}
              className="win-btn !py-[2px] !px-2 text-[11px]"
              title={sfxEnabled ? 'Mute Windows 98 sound effects' : 'Enable Windows 98 sound effects'}
            >
              <SpeakerIcon muted={!sfxEnabled} size={13} />
              <span>{sfxEnabled ? 'SFX: On' : 'SFX: Off'}</span>
            </button>
          </div>
        </nav>

        {/* Main Content Area */}
        <section className="py-5">
          {activeTab === 'apps' && (
            <div className="space-y-3">
              <p className="text-[13px] text-[#111111]">Bald Cat apps.</p>

              {/* Classic File Archive Table */}
              <div>
                <div className="border border-[#7a7a7a] bg-[#b8b8b8] px-3 py-1.5 flex items-center justify-between font-retro-mono text-[12px] text-[#111111]">
                  <span>File archive</span>
                  <span>Windows / ZIP</span>
                </div>

                {apps.length === 0 ? (
                  <div className="py-6 text-[12px] text-[#444444] font-retro-mono">
                    No files in archive.
                  </div>
                ) : (
                  <div className="divide-y divide-[#b5b5b5]">
                    {apps.map((app) => {
                      const appDownloads = downloadCounts[toSafeAppStatId(app.id)] ?? 0;
                      const isDownloadingThis = activeDownloadApp?.id === app.id;
                      return (
                        <div
                          key={app.id}
                          className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="flex items-start gap-3">
                            <div className="pt-0.5 shrink-0">
                              <ComputerIcon size={32} />
                            </div>
                            <div className="space-y-0.5">
                              <div className="font-bold text-[14px] text-[#111111]">
                                {app.name}
                              </div>
                              <p className="text-[12px] text-[#222222] max-w-[480px]">
                                {app.description}
                              </p>
                              <div className="font-retro-mono text-[11px] text-[#444444] tabular-nums pt-0.5">
                                {app.sizeMB.toFixed(2)} MB | {app.zipName}
                              </div>
                              <div className="font-retro-mono text-[11px] text-[#555555] tabular-nums">
                                Added {app.addedDate}
                                {downloadsLoaded && (
                                  <>
                                    {' · '}
                                    {appDownloads} {appDownloads === 1 ? 'download' : 'downloads'}
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                            <button
                              type="button"
                              data-sfx="none"
                              onClick={() => handleDownloadApp(app)}
                              disabled={isDownloadingThis}
                              className="win-btn"
                            >
                              <DownloadGlobeIcon size={15} />
                              <span>{isDownloadingThis ? 'Loading...' : 'Download'}</span>
                            </button>
                            {ownerUnlocked && (
                              <button
                                type="button"
                                onClick={() => handleDeleteApp(app)}
                                className="win-btn text-[11px]"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Table Footer Summary */}
                <div className="border-t border-[#999999] pt-2 pb-1 flex items-center justify-between font-retro-mono text-[12px] text-[#333333] tabular-nums">
                  <span>
                    {apps.length} {apps.length === 1 ? 'file' : 'files'}
                  </span>
                  <span>{totalMB.toFixed(2)} MB total</span>
                </div>
              </div>

              {archiveNotice && (
                <div className="text-[12px] text-[#111111] pt-1">{archiveNotice}</div>
              )}
            </div>
          )}

          {activeTab === 'baldcat' && (
            <div className="py-4">
              {!catLoaded ? (
                <div className="space-y-3 py-6">
                  <HourglassWindowIcon size={36} />
                  <div className="font-retro-mono text-[13px] text-[#111111]">
                    Loading...
                  </div>
                  <WinProgressBar percent={catLoadingPct} widthClass="w-[260px]" />
                </div>
              ) : (
                <div>
                  <img
                    src="/bald-cat.jpg"
                    alt="The bald cat"
                    className="w-[278px] max-w-full h-auto block border border-[#999999]"
                  />
                </div>
              )}
            </div>
          )}

          {activeTab === 'publish' && ownerUnlocked && (
            <PublishAppView
              existingApps={apps}
              firebaseOwnerVerified={firebaseOwnerVerified}
              onPublished={handlePublishApp}
              onCancel={() => setActiveTab('apps')}
              onLock={handleLockPublish}
            />
          )}
        </section>

        {/* Comments Section */}
        <section className="pt-5 mt-2 border-t-2 border-[#111111] space-y-4">
          <h2 className="font-retro-mono font-bold text-[14px] text-[#111111] flex items-center gap-2">
            <CommentsIcon size={18} />
            <span>Comments</span>
          </h2>

          <form onSubmit={handlePostComment} className="space-y-3 max-w-[520px]">
            <div>
              <label htmlFor="comment-name" className="block text-[12px] mb-1 text-[#111111]">
                Name
              </label>
              <input
                id="comment-name"
                type="text"
                value={commentName}
                onChange={(e) => setCommentName(e.target.value)}
                maxLength={COMMENT_NAME_MAX}
                className="win-sunken w-full max-w-[230px] px-2 py-1 text-[13px] text-[#111111]"
              />
            </div>

            <div>
              <label htmlFor="comment-text" className="block text-[12px] mb-1 text-[#111111]">
                Comment
              </label>
              <textarea
                id="comment-text"
                rows={3}
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                maxLength={COMMENT_BODY_MAX}
                className="win-sunken w-full px-2 py-1.5 text-[13px] text-[#111111]"
              />
            </div>

            <div>
              <button type="submit" className="win-btn" disabled={isPostingComment}>
                {isPostingComment ? 'Posting...' : 'Post comment'}
              </button>
              {commentStatus && (
                <div className="text-[12px] text-[#111111] mt-1.5">{commentStatus}</div>
              )}
            </div>
          </form>

          {/* Comments List */}
          <div className="border-t border-dotted border-[#888888] pt-3 space-y-3">
            {displayedComments.map((c) => {
              const isLiveFirestore = liveIds.has(c.id);
              return (
                <div key={c.id} className="pb-2 border-b border-dotted border-[#c0c0c0] last:border-b-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="flex items-baseline gap-3">
                      <span className="font-bold text-[13px] text-[#111111]">{c.name}</span>
                      <span className="font-retro-mono text-[11px] text-[#555555] tabular-nums">
                        {c.date}
                      </span>
                    </div>
                    {ownerUnlocked && firebaseOwnerVerified && isLiveFirestore && (
                      <button
                        type="button"
                        onClick={() => handleDeleteComment(c.id)}
                        className="win-btn !py-[1px] !px-2 text-[11px]"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                  <p className="text-[13px] text-[#111111] mt-0.5 whitespace-pre-wrap">{c.comment}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Footer */}
        <footer className="mt-8 pt-3 border-t border-[#999999] font-retro-mono text-[11px] text-[#333333] flex flex-wrap items-center justify-between gap-2">
          <div>
            BALD CAT REPOSITORY / Windows downloads · Optimized for 1024x768 · Windows 98/XP
          </div>
          <div className="flex items-center gap-3 tabular-nums">
            <a
              href="/rss.xml"
              className="underline text-[#111111] hover:text-[#0a246a]"
            >
              RSS
            </a>
            {visitorCount !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span>Visitors: {String(visitorCount).padStart(6, '0')}</span>
              </>
            )}
          </div>
        </footer>
      </main>

      {/* Owner GitHub Token Verification Dialog */}
      {showAuthModal && (
        <div
          className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Owner access"
        >
          <div className="win-window w-full max-w-[390px]">
            <div className="win-titlebar">
              <span className="flex items-center gap-1.5">
                <LockIcon size={14} />
                <span>Owner Access</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  playWin98Sfx('click');
                  setShowAuthModal(false);
                }}
                className="w-[16px] h-[15px] bg-[#d4d0c8] text-[#111] text-[10px] font-bold leading-none flex items-center justify-center border-t border-l border-white border-r border-b border-r-[#404040] border-b-[#404040] cursor-pointer"
                aria-label="Close"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleAuthSubmit} className="p-3 space-y-3 bg-[#d4d0c8]">
              <div className="text-[12px] text-[#111]">
                Enter your GitHub Personal Access Token (with Contents write permission) to unlock publishing.
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label htmlFor="owner-repo" className="block text-[11px] mb-1 text-[#111]">
                    Repository
                  </label>
                  <input
                    id="owner-repo"
                    type="text"
                    value={authRepo}
                    onChange={(e) => setAuthRepo(e.target.value)}
                    className="win-sunken w-full px-2 py-1 text-[12px] font-retro-mono text-[#111]"
                  />
                </div>
                <div>
                  <label htmlFor="owner-branch" className="block text-[11px] mb-1 text-[#111]">
                    Branch
                  </label>
                  <input
                    id="owner-branch"
                    type="text"
                    value={authBranch}
                    onChange={(e) => setAuthBranch(e.target.value)}
                    className="win-sunken w-full px-2 py-1 text-[12px] font-retro-mono text-[#111]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="owner-token" className="block text-[11px] mb-1 text-[#111]">
                  GitHub Personal Access Token
                </label>
                <input
                  id="owner-token"
                  type="password"
                  autoFocus
                  value={authToken}
                  onChange={(e) => setAuthToken(e.target.value)}
                  placeholder="github_pat_..."
                  className="win-sunken w-full px-2 py-1 text-[12px] font-retro-mono text-[#111]"
                />
              </div>

              {authError && (
                <div className="text-[12px] text-[#990000] font-bold">{authError}</div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button type="submit" className="win-btn font-bold" disabled={isVerifyingAuth}>
                  {isVerifyingAuth ? 'Verifying...' : 'Unlock'}
                </button>
                <button
                  type="button"
                  className="win-btn"
                  onClick={() => setShowAuthModal(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Classic Windows File Download Dialog */}
      {activeDownloadApp && (
        <FileDownloadDialog
          app={activeDownloadApp}
          onComplete={handleDownloadComplete}
          onCancel={() => setActiveDownloadApp(null)}
          onError={(msg) => setArchiveNotice(msg)}
        />
      )}
    </div>
  );
}
