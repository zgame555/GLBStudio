export const TURNAROUND_VIEWS = [
  { key: 'front', dir: [0, 0, 1] },
  { key: 'left', dir: [-1, 0, 0] },
  { key: 'back', dir: [0, 0, -1] },
  { key: 'right', dir: [1, 0, 0] },
] as const

export type TurnaroundViewKey = (typeof TURNAROUND_VIEWS)[number]['key']

export type TurnaroundCell = {
  x: number
  y: number
  w: number
  h: number
}

export type TurnaroundLayout = {
  width: number
  height: number
  pad: number
  gap: number
  headerH: number
  footerH: number
  cells: TurnaroundCell[]
}

export function computeTurnaroundLayout(cellSize = 512, count = 4): TurnaroundLayout {
  const pad = Math.round(cellSize * 0.0625) // 32px at 512
  const gap = Math.round(cellSize * 0.039) // 20px at 512
  const headerH = Math.round(cellSize * 0.14) // 72px at 512
  const footerH = Math.round(cellSize * 0.09) // 46px at 512
  const width = pad * 2 + cellSize * count + gap * Math.max(0, count - 1)
  const height = headerH + cellSize + footerH
  const cells: TurnaroundCell[] = []
  for (let i = 0; i < count; i++) {
    cells.push({
      x: pad + i * (cellSize + gap),
      y: headerH,
      w: cellSize,
      h: cellSize,
    })
  }
  return { width, height, pad, gap, headerH, footerH, cells }
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

export function composeTurnaroundCanvas(
  panels: HTMLCanvasElement[],
  meta: {
    title: string
    labels: [string, string, string, string]
    subtitle: string
  },
): HTMLCanvasElement {
  const cellSize = 512
  const layout = computeTurnaroundLayout(cellSize, 4)
  const canvas = document.createElement('canvas')
  canvas.width = layout.width
  canvas.height = layout.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context unavailable')

  // Dark studio gradient backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, layout.height)
  bg.addColorStop(0, '#12131a')
  bg.addColorStop(1, '#191b25')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, layout.width, layout.height)

  // Header
  ctx.fillStyle = '#f2f3f8'
  ctx.font = '600 26px Inter, "IBM Plex Sans Thai", sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillText(meta.title || 'Character', layout.pad, layout.headerH / 2)

  ctx.fillStyle = '#9aa0b8'
  ctx.font = '500 16px Inter, "IBM Plex Sans Thai", sans-serif'
  ctx.textAlign = 'right'
  ctx.fillText('4-Side Turnaround', layout.width - layout.pad, layout.headerH / 2)

  // Panels
  for (let i = 0; i < layout.cells.length; i++) {
    const cell = layout.cells[i]
    ctx.save()
    roundedRect(ctx, cell.x, cell.y, cell.w, cell.h, 16)
    const cardGrad = ctx.createLinearGradient(cell.x, cell.y, cell.x, cell.y + cell.h)
    cardGrad.addColorStop(0, '#202230')
    cardGrad.addColorStop(1, '#171923')
    ctx.fillStyle = cardGrad
    ctx.fill()
    ctx.strokeStyle = '#2c2e3d'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.clip()

    const panel = panels[i]
    if (panel) {
      const scale = Math.min(cell.w / panel.width, cell.h / panel.height)
      const dw = panel.width * scale
      const dh = panel.height * scale
      ctx.drawImage(panel, cell.x + (cell.w - dw) / 2, cell.y + (cell.h - dh) / 2, dw, dh)
    }

    // View label pill
    const label = meta.labels[i] || TURNAROUND_VIEWS[i]?.key || ''
    ctx.font = '600 15px Inter, "IBM Plex Sans Thai", sans-serif'
    const pillW = Math.max(66, Math.ceil(ctx.measureText(label).width) + 24)
    roundedRect(ctx, cell.x + 14, cell.y + 14, pillW, 30, 8)
    ctx.fillStyle = 'rgba(18, 19, 26, 0.78)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(197, 179, 255, 0.35)'
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.fillStyle = '#e6e0ff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, cell.x + 14 + pillW / 2, cell.y + 29)
    ctx.restore()
  }

  // Footer
  ctx.fillStyle = '#8b91a8'
  ctx.font = '500 14px Inter, "IBM Plex Sans Thai", sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(meta.subtitle, layout.pad, layout.height - layout.footerH / 2)

  ctx.textAlign = 'right'
  ctx.fillStyle = '#a48dff'
  ctx.fillText('GLB Parts Studio', layout.width - layout.pad, layout.height - layout.footerH / 2)

  return canvas
}
