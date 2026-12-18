import React, { useRef, useState } from 'react';
import { Check, Crop, FileText, Film, Folder, Image as ImageIcon, RefreshCw, Upload, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { uploadMediaFile } from '../lib/chatService';
import { recordPermissionEvent } from '../lib/permissions';
import { useAuth } from '../context/AuthContext';
import { MessageAttachment } from '../types';

interface GalleryPickerModalProps {
  onSendAttachments: (attachments: MessageAttachment[], caption: string) => Promise<void>;
  onClose: () => void;
}

type Tab = 'photos' | 'videos' | 'documents' | 'albums';

async function compressAndCropImage(file: File, cropSquare: boolean): Promise<File> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let sx = 0;
      let sy = 0;
      let sw = img.width;
      let sh = img.height;
      if (cropSquare) {
        const minSide = Math.min(img.width, img.height);
        sx = (img.width - minSide) / 2;
        sy = (img.height - minSide) / 2;
        sw = minSide;
        sh = minSide;
      }
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(sw, sh));
      canvas.width = Math.round(sw * scale);
      canvas.height = Math.round(sh * scale);
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (!blob) return resolve(file);
          resolve(new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' }));
        },
        'image/jpeg',
        0.82
      );
    };
    img.onerror = () => resolve(file);
    img.src = URL.createObjectURL(file);
  });
}

export const GalleryPickerModal: React.FC<GalleryPickerModalProps> = ({
  onSendAttachments,
  onClose,
}) => {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('photos');
  const [files, setFiles] = useState<File[]>([]);
  const [cropSquare, setCropSquare] = useState(false);
  const [compress, setCompress] = useState(true);
  const [albumName, setAlbumName] = useState('General');
  const [caption, setCaption] = useState('');
  const [progress, setProgress] = useState<number>(0);
  const [uploading, setUploading] = useState(false);
  const [failed, setFailed] = useState(false);
  const cancelledRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const acceptMap: Record<Tab, string> = {
    photos: 'image/*',
    videos: 'video/*',
    documents: '.pdf,.doc,.docx,.txt,.csv,.xlsx,.zip',
    albums: 'image/*,video/*',
  };

  const handleSelectFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    if (picked.length === 0) return;
    if (user) {
      await recordPermissionEvent(user.id, tab === 'documents' ? 'documents' : 'gallery', 'granted', 'gallery_picker');
    }
    setFiles(picked);
    setFailed(false);
  };

  const handleUploadAndSend = async () => {
    if (files.length === 0 || !user) return;
    cancelledRef.current = false;
    setUploading(true);
    setFailed(false);
    setProgress(5);
    try {
      const uploaded: MessageAttachment[] = [];
      for (let i = 0; i < files.length; i++) {
        if (cancelledRef.current) throw new Error('Cancelled');
        let f = files[i];
        if (f.type.startsWith('image/') && (compress || cropSquare)) {
          f = await compressAndCropImage(f, cropSquare);
        }
        const att = await uploadMediaFile(f, tab === 'videos' ? 'videos' : 'attachments');
        if (cancelledRef.current) throw new Error('Cancelled');
        await supabase.from('media_uploads').insert({
          user_id: user.id,
          file_name: att.file_name,
          file_url: att.file_url,
          file_type: att.file_type,
          mime_type: att.mime_type,
          file_size: att.file_size,
          album_name: albumName.trim() || 'General',
        });
        uploaded.push(att);
        setProgress(Math.round(((i + 1) * 100) / files.length));
      }
      await onSendAttachments(uploaded, caption);
      onClose();
    } catch {
      if (!cancelledRef.current) setFailed(true);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 w-full max-w-md max-h-[88vh] flex flex-col space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-base">Media & Gallery Picker</h3>
          <button onClick={onClose}><X className="w-5 h-5 text-zinc-400" /></button>
        </div>

        <div className="grid grid-cols-4 gap-1.5 text-xs">
          {([
            { id: 'photos', label: 'Photos', icon: ImageIcon },
            { id: 'videos', label: 'Videos', icon: Film },
            { id: 'documents', label: 'Docs', icon: FileText },
            { id: 'albums', label: 'Albums', icon: Folder },
          ] as const).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => {
                setTab(id);
                setFiles([]);
              }}
              className={`py-2 rounded-xl font-semibold flex flex-col items-center gap-1 ${
                tab === id ? 'bg-brand-600 text-white' : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {tab === 'albums' && (
          <input
            value={albumName}
            onChange={(e) => setAlbumName(e.target.value)}
            placeholder="Album Name (e.g. Trip, Work)"
            className="w-full px-3.5 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs outline-none"
          />
        )}

        <input
          ref={inputRef}
          type="file"
          multiple={tab !== 'documents'}
          accept={acceptMap[tab]}
          onChange={handleSelectFiles}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full py-6 rounded-2xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 flex flex-col items-center justify-center gap-1.5 text-xs text-zinc-500 hover:border-brand-500"
        >
          <Upload className="w-6 h-6 text-brand-500" />
          <span>Tap to select {tab} via Android Picker</span>
        </button>

        {files.length > 0 && (
          <div className="space-y-2 overflow-y-auto max-h-48">
            <div className="grid grid-cols-3 gap-2">
              {files.map((f, idx) =>
                f.type.startsWith('image/') ? (
                  <img
                    key={idx}
                    src={URL.createObjectURL(f)}
                    alt={f.name}
                    className={`w-full h-20 object-cover rounded-xl ${cropSquare ? 'aspect-square' : ''}`}
                  />
                ) : f.type.startsWith('video/') ? (
                  <video key={idx} src={URL.createObjectURL(f)} className="w-full h-20 object-cover rounded-xl" />
                ) : (
                  <div key={idx} className="p-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-[10px] truncate">
                    {f.name}
                  </div>
                )
              )}
            </div>

            {tab === 'photos' && (
              <div className="flex items-center gap-3 text-xs">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={cropSquare} onChange={(e) => setCropSquare(e.target.checked)} />
                  <Crop className="w-3.5 h-3.5" /> Square Crop
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={compress} onChange={(e) => setCompress(e.target.checked)} />
                  Compress
                </label>
              </div>
            )}
          </div>
        )}

        <input
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Add a caption (optional)..."
          className="w-full px-3.5 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs outline-none"
        />

        {uploading && (
          <div className="space-y-1.5">
            <div className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
              <div className="h-full bg-brand-600 transition-all" style={{ width: `${progress}%` }} />
            </div>
            <div className="flex justify-between text-[11px] text-zinc-500">
              <span>Uploading {progress}%</span>
              <button type="button" onClick={() => { cancelledRef.current = true; setUploading(false); }} className="text-rose-500 font-semibold">
                Cancel
              </button>
            </div>
          </div>
        )}

        {failed && (
          <button type="button" onClick={handleUploadAndSend} className="w-full py-2 rounded-xl bg-amber-500/15 text-amber-500 text-xs font-semibold flex items-center justify-center gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" /> Retry Failed Upload
          </button>
        )}

        <button
          type="button"
          disabled={files.length === 0 || uploading}
          onClick={handleUploadAndSend}
          className="w-full py-3 rounded-2xl bg-brand-600 text-white text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          <Check className="w-4 h-4" /> Send {files.length > 0 ? `(${files.length})` : ''}
        </button>
      </div>
    </div>
  );
};
