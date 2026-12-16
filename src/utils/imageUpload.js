// 上传头像（第 54 次更新）。原图可能有数 MB，localStorage 还需存储剧情记录。通过画布居中裁成正方形，缩至最大 320 像素，再以 0.82 的质量输出 JPEG。含 Base64 通常只需 20 至 45 KB。

const MAX_SIZE = 320
const QUALITY = 0.82
// 先检查文件大小，拦截过大的 4K 截图或 RAW 照片。
const MAX_INPUT_BYTES = 12 * 1024 * 1024

export const AVATAR_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif'

/**
 * 将图片文件压缩为正方形 JPEG。
 * @param {File} file
 * @returns {Promise<string>} 数据 URL
 */
export function fileToAvatarDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('尚未选择文件。'))
    if (!file.type.startsWith('image/')) {
      return reject(new Error('文件不是图片。请选择 PNG、JPG 或 WEBP 图片。'))
    }
    if (file.size > MAX_INPUT_BYTES) {
      return reject(new Error('图片超过 12 MB，请选择小一点的图片。'))
    }

    const reader = new FileReader()
    reader.onerror = () => reject(new Error('无法读取图片文件。'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('图片损坏或格式不受支持。'))
      img.onload = () => {
        try {
          // 居中裁成方形以适配头像框。
          const side = Math.min(img.width, img.height)
          const sx = (img.width - side) / 2
          const sy = (img.height - side) / 2
          const out = Math.min(side, MAX_SIZE)

          const canvas = document.createElement('canvas')
          canvas.width = out
          canvas.height = out
          const ctx = canvas.getContext('2d')
          // JPEG 不支持透明通道。先填入应用深色背景，防止透明区域变黑。
          ctx.fillStyle = '#0f1115'
          ctx.fillRect(0, 0, out, out)
          ctx.imageSmoothingQuality = 'high'
          ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out)

          const dataUrl = canvas.toDataURL('image/jpeg', QUALITY)
          if (!dataUrl || dataUrl.length < 100) throw new Error('图片压缩失败。')
          resolve(dataUrl)
        } catch (err) {
          reject(new Error(`无法处理图片：${err.message}`))
        }
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  })
}

/** 估算数据 URL 大小（KB），用于保存前的提醒。 */
export function dataUrlSizeKb(dataUrl) {
  if (!dataUrl) return 0
  const b64 = dataUrl.split(',')[1] ?? ''
  return Math.round((b64.length * 3) / 4 / 1024)
}
