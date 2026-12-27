import type { SteamProfile } from './deadlockApi'
import type { WrappedStats2026 } from './wrappedStats'

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

export async function renderShareCardDataUrl(
  profile: SteamProfile,
  stats: WrappedStats2026
): Promise<string> {
  const width = 1080
  const height = 1350
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context unavailable')

  // Background base
  ctx.fillStyle = '#070a10'
  ctx.fillRect(0, 0, width, height)

  // Subtle corner glows (mint + gold — no purple)
  const mintGlow = ctx.createRadialGradient(180, 140, 20, 180, 140, 520)
  mintGlow.addColorStop(0, 'rgba(94, 230, 176, 0.22)')
  mintGlow.addColorStop(1, 'rgba(7, 10, 16, 0)')
  ctx.fillStyle = mintGlow
  ctx.fillRect(0, 0, width, height)

  const goldGlow = ctx.createRadialGradient(920, 1180, 20, 920, 1180, 520)
  goldGlow.addColorStop(0, 'rgba(255, 209, 102, 0.16)')
  goldGlow.addColorStop(1, 'rgba(7, 10, 16, 0)')
  ctx.fillStyle = goldGlow
  ctx.fillRect(0, 0, width, height)

  // Tactical grid lines
  ctx.strokeStyle = 'rgba(255,255,255,0.035)'
  ctx.lineWidth = 1
  for (let x = 0; x <= width; x += 60) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
    ctx.stroke()
  }
  for (let y = 0; y <= height; y += 60) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
  }

  // Outer poster frame
  ctx.strokeStyle = 'rgba(94, 230, 176, 0.28)'
  ctx.lineWidth = 2
  roundRect(ctx, 44, 44, width - 88, height - 88, 36)
  ctx.stroke()

  // Header brand
  ctx.fillStyle = '#5ee6b0'
  ctx.font = '700 26px "JetBrains Mono Variable", "JetBrains Mono", monospace'
  ctx.fillText('DEADLOCK ATLAS  //  2026 WRAPPED', 88, 118)

  ctx.fillStyle = '#8f9cae'
  ctx.font = '500 22px "Inter Variable", "Inter", sans-serif'
  ctx.textAlign = 'right'
  ctx.fillText(stats.includedModes.join(' · ') || '2026 Matches', width - 88, 118)
  ctx.textAlign = 'left'

  // Player name & title
  ctx.fillStyle = '#e9eef5'
  ctx.font = '800 68px "Sora Variable", "Sora", sans-serif'
  ctx.fillText(profile.name.slice(0, 18), 88, 224)

  // Title pill
  ctx.fillStyle = 'rgba(255, 209, 102, 0.14)'
  roundRect(ctx, 88, 258, 560, 62, 16)
  ctx.fill()
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.45)'
  ctx.lineWidth = 1.5
  ctx.stroke()

  ctx.fillStyle = '#ffd166'
  ctx.font = '700 28px "Sora Variable", "Sora", sans-serif'
  ctx.fillText(`★ ${stats.playerTitle.title}`, 114, 299)

  // Rank badge (if present)
  if (stats.rank) {
    ctx.fillStyle = '#e9eef5'
    ctx.font = '700 24px "JetBrains Mono Variable", "JetBrains Mono", monospace'
    ctx.textAlign = 'right'
    ctx.fillText(stats.rank.label.toUpperCase(), width - 88, 298)
    ctx.textAlign = 'left'
  }

  // Primary 2x2 metric grid
  const metrics = [
    { label: 'MATCHES PLAYED', value: stats.totalMatches.toLocaleString(), color: '#5ee6b0' },
    { label: 'HOURS IN 2026', value: stats.hoursPlayed.toFixed(1), color: '#ffd166' },
    { label: 'WIN RATE', value: `${stats.winRate.toFixed(1)}%`, color: '#e9eef5' },
    { label: 'BEST WIN STREAK', value: `${stats.longestWinStreak}W`, color: '#7cc4f5' }
  ]

  metrics.forEach((m, idx) => {
    const col = idx % 2
    const row = Math.floor(idx / 2)
    const x = 88 + col * 462
    const y = 374 + row * 190
    ctx.fillStyle = '#0e141e'
    roundRect(ctx, x, y, 442, 164, 24)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.09)'
    ctx.lineWidth = 1.5
    ctx.stroke()

    ctx.fillStyle = '#8f9cae'
    ctx.font = '600 20px "JetBrains Mono Variable", "JetBrains Mono", monospace'
    ctx.fillText(m.label, x + 32, y + 54)

    ctx.fillStyle = m.color
    ctx.font = '800 68px "Sora Variable", "Sora", sans-serif'
    ctx.fillText(m.value, x + 32, y + 128)
  })

  // Top 5 Heroes section
  ctx.fillStyle = '#8f9cae'
  ctx.font = '600 22px "JetBrains Mono Variable", "JetBrains Mono", monospace'
  ctx.fillText('TOP HEROES', 88, 804)

  const maxMatches = stats.topHeroes[0]?.matches || 1
  stats.topHeroes.slice(0, 5).forEach((hero, i) => {
    const y = 834 + i * 74
    ctx.fillStyle = '#0e141e'
    roundRect(ctx, 88, y, width - 176, 58, 14)
    ctx.fill()

    const barW = Math.max(24, ((width - 176) * hero.matches) / maxMatches)
    ctx.fillStyle = i === 0 ? 'rgba(94, 230, 176, 0.22)' : 'rgba(255, 255, 255, 0.06)'
    roundRect(ctx, 88, y, barW, 58, 14)
    ctx.fill()

    ctx.fillStyle = i === 0 ? '#5ee6b0' : '#8f9cae'
    ctx.font = '700 22px "JetBrains Mono Variable", "JetBrains Mono", monospace'
    ctx.fillText(`0${i + 1}`, 114, y + 37)

    ctx.fillStyle = '#e9eef5'
    ctx.font = '700 25px "Sora Variable", "Sora", sans-serif'
    ctx.fillText(hero.name, 168, y + 38)

    ctx.fillStyle = '#8f9cae'
    ctx.font = '600 21px "JetBrains Mono Variable", "JetBrains Mono", monospace'
    ctx.textAlign = 'right'
    ctx.fillText(`${hero.matches}G · ${hero.winRate.toFixed(0)}% WR`, width - 114, y + 37)
    ctx.textAlign = 'left'
  })

  // Bottom attribution
  ctx.strokeStyle = 'rgba(255,255,255,0.09)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(88, 1226)
  ctx.lineTo(width - 88, 1226)
  ctx.stroke()

  ctx.fillStyle = '#8f9cae'
  ctx.font = '500 20px "Inter Variable", "Inter", sans-serif'
  ctx.fillText('Data: deadlock-api.com · Independent fan project, not affiliated with Valve', 88, 1266)

  ctx.fillStyle = '#5ee6b0'
  ctx.font = '700 20px "JetBrains Mono Variable", "JetBrains Mono", monospace'
  ctx.textAlign = 'right'
  ctx.fillText(`ID ${profile.accountId}`, width - 88, 1266)
  ctx.textAlign = 'left'

  return canvas.toDataURL('image/png')
}
