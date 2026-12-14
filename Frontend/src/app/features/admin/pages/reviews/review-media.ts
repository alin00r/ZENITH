export const reviewVideoMaxBytes = 30_000_000;
export function validateReviewFile(file: File) {
  const video = file.type === 'video/mp4';
  if (
    !file.size ||
    !['image/jpeg', 'image/png', 'image/webp', 'video/mp4'].includes(file.type) ||
    file.size > (video ? reviewVideoMaxBytes : 5_000_000)
  )
    throw new Error('Choose a JPG, PNG or WebP image up to 5 MB, or an MP4 video up to 30 MB');
  return video ? 'video' : 'image';
}

export function videoPoster(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file),
      video = document.createElement('video');
    const timer = setTimeout(
      () => finish(new Error('This video could not be read Try an MP4 H264 video')),
      12000,
    );
    function finish(error?: Error, blob?: Blob | null) {
      clearTimeout(timer);
      video.onloadedmetadata = video.onseeked = video.onerror = null;
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      if (error || !blob) reject(error || new Error('Could not create a video cover'));
      else resolve(blob);
    }
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.onloadedmetadata = () => {
      if (
        !Number.isFinite(video.duration) ||
        video.duration <= 0 ||
        video.duration > 120 ||
        !video.videoWidth ||
        !video.videoHeight
      )
        return finish(new Error('Use a video up to 2 minutes'));
      video.currentTime = Math.min(0.2, video.duration / 2);
    };
    video.onseeked = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(600, video.videoWidth);
      canvas.height = Math.round((canvas.width * video.videoHeight) / video.videoWidth);
      const context = canvas.getContext('2d');
      if (!context) return finish(new Error('Could not create a video cover'));
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => finish(undefined, blob), 'image/jpeg', 0.85);
    };
    video.onerror = () => finish(new Error('This video could not be read Try an MP4 H264 video'));
    video.src = url;
  });
}
