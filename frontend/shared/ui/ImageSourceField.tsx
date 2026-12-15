import { Loader2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  emptyImageSource,
  libraryImageContentUrl,
  withImageUrl,
  withLibraryImage,
  type ImageSourceValue,
  type LibraryImageChooserComponent,
} from './imageSource';

/** ImageSourceFieldProps 描述图片来源输入控件。 */
export interface ImageSourceFieldProps {
  /** value 是当前图片来源。 */
  value: ImageSourceValue;
  /** onChange 返回用户修改后的图片来源。 */
  onChange: (next: ImageSourceValue) => void;
  /** chooser 是应用壳注入的图片库选择器；缺省时依然支持一键上传本地图片。 */
  chooser?: LibraryImageChooserComponent;
  /** urlPlaceholder 是外链输入框的占位提示。 */
  urlPlaceholder?: string;
  /** allowUrl 为 false 时隐藏外链输入，只允许上传本地图片或从图片库选择。 */
  allowUrl?: boolean;
}

/** ImageSourceField 支持“一键上传本地图片”、“图片库选择”与“外链 URL”，上传本地图片直接存入内置图片库。 */
export const ImageSourceField = ({ value, onChange, chooser: Chooser, urlPlaceholder = '或粘贴图片外链 https://...', allowUrl = true }: ImageSourceFieldProps) => {
  // open 表示图片库选择器是否打开，属于瞬时界面状态。
  const [open, setOpen] = useState(false);
  // uploading 表示正在上传本地图片到后端图片库。
  const [uploading, setUploading] = useState(false);
  // uploadError 保存最近一次本地上传失败原因。
  const [uploadError, setUploadError] = useState('');
  // fileInputRef 触发隐藏的本地文件选择框。
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleLocalFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || uploading) return;
    setUploading(true);
    setUploadError('');
    try {
      const formData = new FormData();
      formData.append('files', file);
      const res = await fetch('/api/v1/library/images', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      const firstResult = Array.isArray(data?.results) ? data.results[0] : null;
      const uploadedID = Number(firstResult?.image?.id || 0);
      if (!res.ok || uploadedID <= 0) {
        throw new Error(firstResult?.error || data?.message || '上传失败，请确认是有效的 JPG/PNG/WEBP 图片');
      }
      onChange(withLibraryImage(uploadedID));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : '上传图片失败');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-2">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        onChange={event => void handleLocalFileChange(event)}
        className="hidden"
      />
      {value.libraryImageId > 0 ? (
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2.5">
          <img src={libraryImageContentUrl(value.libraryImageId)} alt="已上传发货图片" className="h-14 w-14 rounded-lg bg-slate-100 object-cover border border-slate-100" />
          <div className="flex-1 min-w-0">
            <div className="text-sm font-bold text-slate-800 truncate">本地图片 #{value.libraryImageId}</div>
            <div className="text-xs text-emerald-600">已上传到本地库，自动发货时直接发送此图</div>
          </div>
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {uploading ? '上传中…' : '更换图片'}
          </button>
          {Chooser && <button type="button" onClick={/* 打开选择器更换图片。 */ () => setOpen(true)} className="text-xs font-bold text-blue-600">图片库</button>}
          <button type="button" onClick={/* 清除当前图片来源。 */ () => onChange(emptyImageSource)} className="text-xs font-bold text-red-600 hover:underline">清除</button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="ios-btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-3 text-xs font-bold disabled:opacity-50"
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {uploading ? '正在上传…' : '上传本地图片'}
          </button>
          {allowUrl && (
            <input
              value={value.url}
              onChange={/* 输入外链会清除图片库引用。 */ event => onChange(withImageUrl(event.target.value))}
              placeholder={urlPlaceholder}
              className="flex-1 min-w-[200px] ios-input px-4 py-3 rounded-xl text-sm"
            />
          )}
          {Chooser && <button type="button" onClick={/* 打开图片库选择器。 */ () => setOpen(true)} className="shrink-0 rounded-xl border border-slate-200 px-3 py-3 text-xs font-bold text-blue-600">从图片库选择</button>}
        </div>
      )}
      {uploadError && <p className="text-xs font-medium text-red-600">{uploadError}</p>}
      {Chooser && <Chooser open={open} onClose={/* 关闭选择器。 */ () => setOpen(false)} onSelect={/* 选中后切换为图片库图片并关闭。 */ image => { onChange(withLibraryImage(image.id)); setOpen(false); }} />}
    </div>
  );
};
