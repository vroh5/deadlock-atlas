import { GITHUB_URL } from '@/lib/deadlockApi'
import { AtlasLogo } from './AtlasLogo'

export function Footer() {
  return (
    <footer className="relative z-10 border-t border-white/10 bg-[#070a10]">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-5 py-10 text-xs text-[#8f9cae] sm:flex-row sm:items-center sm:px-8">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5 text-[#e9eef5]">
            <AtlasLogo className="h-6 w-6" />
            <span className="font-display text-sm font-bold">Deadlock Atlas</span>
          </div>
          <p className="max-w-md leading-relaxed">
            Fan project built for the Deadlock community. Not affiliated with, endorsed by, or
            sponsored by Valve Corporation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <a
            href="https://deadlock-api.com"
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-[#5ee6b0]"
          >
            Data from deadlock-api.com
          </a>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-[#5ee6b0]"
          >
            GitHub
          </a>
          <span className="font-mono text-[11px] text-[#8f9cae]/70">MIT</span>
        </div>
      </div>
    </footer>
  )
}
