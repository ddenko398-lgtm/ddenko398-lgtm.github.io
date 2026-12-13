import React, { useState } from 'react';
import { OWNER_EMAIL, signInOwnerWithGoogle } from '../firebase';
import { BaldCatApp } from '../types';
import {
  loadGitHubConfig,
  publishAppToGitHub,
  sanitizeArchiveFilename,
} from '../utils/githubPublish';
import { saveCustomArchiveFile } from '../utils/storage';

interface PublishAppViewProps {
  existingApps: BaldCatApp[];
  firebaseOwnerVerified: boolean;
  onPublished: (app: BaldCatApp, syncedApps: BaldCatApp[]) => void;
  onCancel: () => void;
  onLock: () => void;
}

export function PublishAppView({
  existingApps,
  firebaseOwnerVerified,
  onPublished,
  onCancel,
  onLock,
}: PublishAppViewProps) {
  const ghConfig = loadGitHubConfig();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [attachedFile, setAttachedFile] = useState<File | null>(null);

  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg('Please enter a project name.');
      return;
    }
    if (!attachedFile) {
      setErrorMsg('Please attach your .zip or .exe file.');
      return;
    }

    setErrorMsg('');
    setStatusMsg('Uploading file and updating apps.json on GitHub...');
    setIsSubmitting(true);

    const safeFilename = sanitizeArchiveFilename(attachedFile.name);
    const sizeMB = Math.max(0.01, Number((attachedFile.size / (1024 * 1024)).toFixed(2)));
    const today = new Date().toISOString().slice(0, 10);
    const id = `app-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const newApp: BaldCatApp = {
      id,
      name: trimmedName,
      zipName: safeFilename,
      description: description.trim() || `Windows app. ${safeFilename}`,
      sizeMB,
      addedDate: today,
      downloadUrl: `/downloads/${safeFilename}`,
      hasFile: true,
    };

    try {
      await saveCustomArchiveFile(id, attachedFile);
      const syncedApps = await publishAppToGitHub(ghConfig, newApp, attachedFile);
      setIsSubmitting(false);
      onPublished(newApp, syncedApps);
    } catch (err) {
      setIsSubmitting(false);
      setStatusMsg('');
      setErrorMsg(err instanceof Error ? err.message : 'Publish failed.');
    }
  };

  const handleVerifyGoogle = async () => {
    setErrorMsg('');
    try {
      await signInOwnerWithGoogle();
      setStatusMsg(`Verified ${OWNER_EMAIL} for posting as Denn and moderating comments.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('unauthorized-domain')) {
        setErrorMsg(
          `Add ${window.location.hostname} to Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else {
        setErrorMsg(msg);
      }
    }
  };

  const handleExportManifest = () => {
    const manifestJson = JSON.stringify(existingApps, null, 2) + '\n';
    const blob = new Blob([manifestJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'apps.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-[#111]">
          Publish a project to <span className="font-retro-mono">{ghConfig.repo}</span>.
        </p>
        <button type="button" onClick={onLock} className="win-btn text-[11px]">
          Lock publish tab
        </button>
      </div>

      <div className="border border-[#7a7a7a] bg-[#b8b8b8] px-3 py-1.5 flex items-center justify-between font-retro-mono text-[12px] text-[#111]">
        <span>Publish project</span>
        <span>Windows / ZIP / EXE</span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3 pt-1 max-w-[540px]">
        <div>
          <label htmlFor="pub-name" className="block text-[12px] mb-1 text-[#111]">
            Project name
          </label>
          <input
            id="pub-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            className="win-sunken w-full max-w-[300px] px-2 py-1 text-[13px] text-[#111]"
          />
        </div>

        <div>
          <label htmlFor="pub-desc" className="block text-[12px] mb-1 text-[#111]">
            Description
          </label>
          <textarea
            id="pub-desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={240}
            className="win-sunken w-full px-2 py-1.5 text-[13px] text-[#111]"
          />
        </div>

        <div>
          <label htmlFor="pub-file" className="block text-[12px] mb-1 text-[#111]">
            Project file (.zip or .exe)
          </label>
          <input
            id="pub-file"
            type="file"
            accept=".zip,.exe,.rar,.7z"
            onChange={(e) => setAttachedFile(e.target.files?.[0] || null)}
            className="text-[12px] text-[#111]"
          />
          {attachedFile && (
            <div className="font-retro-mono text-[11px] text-[#333] mt-1">
              Selected: {attachedFile.name} ({(attachedFile.size / (1024 * 1024)).toFixed(2)} MB)
            </div>
          )}
        </div>

        <div className="win-groupbox bg-[#dcdcdc] flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-[#222]">
            Comment identity (<strong>Denn</strong>):{' '}
            {firebaseOwnerVerified ? (
              <span className="font-bold text-[#006600]">Verified ({OWNER_EMAIL})</span>
            ) : (
              <span>Not verified yet</span>
            )}
          </div>
          {!firebaseOwnerVerified && (
            <button type="button" onClick={handleVerifyGoogle} className="win-btn text-[11px]">
              Verify Google account
            </button>
          )}
        </div>

        {statusMsg && (
          <div className="font-retro-mono text-[12px] text-[#0a246a]">{statusMsg}</div>
        )}
        {errorMsg && (
          <div className="text-[12px] text-[#990000] font-bold">{errorMsg}</div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <button type="submit" className="win-btn font-bold" disabled={isSubmitting}>
              {isSubmitting ? 'Publishing...' : 'Publish to GitHub'}
            </button>
            <button type="button" className="win-btn" onClick={onCancel}>
              Cancel
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportManifest}
            className="win-btn text-[11px]"
          >
            Download apps.json
          </button>
        </div>
      </form>
    </div>
  );
}
