import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state'
import type { EditorView } from '@milkdown/kit/prose/view'
import { ImageInsertService } from '@/services/image/ImageInsertService'
import type { ImageInsertOptions } from '@core/entities/image/ImageInsertOptions'
import type { ImageInsertContext } from '@core/domain/ports/services/image/IImageInsertStrategy'
import { fileToImageSource, blobToImageSource, urlToImageSource } from '@/services/image/ImagePasteHandler'
import { $prose } from '@milkdown/utils'

const imagePastePluginKey = new PluginKey('imagePaste')

export function createImagePastePlugin(
  imageInsertService: ImageInsertService,
  getOptions: () => ImageInsertOptions,
  getContext: () => ImageInsertContext
) {
  return $prose(() => new Plugin({
    key: imagePastePluginKey,
    props: {
      handleDOMEvents: {
        paste: (view: EditorView, event: ClipboardEvent) => {
          const clipboardData = event.clipboardData
          if (!clipboardData) return false

          if (clipboardData.files && clipboardData.files.length > 0) {
            for (const file of clipboardData.files) {
              if (file.type.startsWith('image/')) {
                event.preventDefault()
                event.stopPropagation()
                handleFilePaste(file, imageInsertService, getOptions(), getContext())
                return true
              }
            }
          }

          if (clipboardData.items && clipboardData.items.length > 0) {
            for (const item of clipboardData.items) {
              if (item.type.startsWith('image/')) {
                event.preventDefault()
                event.stopPropagation()
                handleItemPaste(item, imageInsertService, getOptions(), getContext())
                return true
              }
            }
          }

          const html = clipboardData.getData('text/html')
          if (html) {
            const imgMatch = html.match(/<img[^>]+src="([^"]+)"/i)
            if (imgMatch && imgMatch[1]) {
              const imgUrl = imgMatch[1]
              if (imgUrl.startsWith('http://') || imgUrl.startsWith('https://') || imgUrl.startsWith('data:')) {
                event.preventDefault()
                event.stopPropagation()
                handleUrlPaste(imgUrl, imageInsertService, getOptions(), getContext())
                return true
              }
            }
          }

          return false
        },
        // 从资源管理器拖图片进编辑器：不接管的话，Crepe 内置图片块会直接
        // 用 blob: URL 插入，文档里存下的是一段只在当前会话有效的临时链接，
        // 重启后必然裂图。这里和粘贴走同一条 ImageInsertService 路径，
        // 把图片真正复制到仓库目录。
        drop: (view: EditorView, event: DragEvent) => {
          const dataTransfer = event.dataTransfer
          if (!dataTransfer) return false
          const files = Array.from(dataTransfer.files ?? []).filter(file => file.type.startsWith('image/'))
          if (files.length === 0) return false

          event.preventDefault()
          event.stopPropagation()

          // 把光标移动到落点：拖动前用户可能停在别处，否则图片会插到
          // 上一次的光标位置，看起来像"拖到 A 处却出现在 B 处"。
          const coords = view.posAtCoords({ left: event.clientX, top: event.clientY })
          if (coords) {
            const selection = TextSelection.near(view.state.doc.resolve(coords.pos))
            view.dispatch(view.state.tr.setSelection(selection))
          }
          view.focus()

          // 多张图按顺序插入：每张都要落盘，并行发起会让插入顺序随机。
          void (async () => {
            for (const file of files) {
              await handleFilePaste(file, imageInsertService, getOptions(), getContext())
            }
          })()
          return true
        },
        dragover: (_view: EditorView, event: DragEvent) => {
          const items = event.dataTransfer?.items
          if (!items) return false
          const hasImageFile = Array.from(items).some(
            item => item.kind === 'file' && item.type.startsWith('image/')
          )
          if (!hasImageFile) return false
          // 必须在这里 preventDefault 才算"允许放下"，同时覆盖掉
          // Crepe 图片块默认的 blob 上传行为。
          event.preventDefault()
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
          return true
        },
      },
    },
  }))
}

async function handleFilePaste(
  file: File,
  service: ImageInsertService,
  options: ImageInsertOptions,
  context: ImageInsertContext
) {
  const hasPath = !!(file as File & { path?: string }).path
  const source = hasPath
    ? await fileToImageSource(file)
    : await blobToImageSource(file)
  await service.insertWith(source, options, context)
}

async function handleItemPaste(
  item: DataTransferItem,
  service: ImageInsertService,
  options: ImageInsertOptions,
  context: ImageInsertContext
) {
  const blob = item.getAsFile()
  if (!blob) return
  const source = await blobToImageSource(blob)
  await service.insertWith(source, options, context)
}

async function handleUrlPaste(
  url: string,
  service: ImageInsertService,
  options: ImageInsertOptions,
  context: ImageInsertContext
) {
  const source = urlToImageSource(url)
  await service.insertWith(source, options, context)
}
