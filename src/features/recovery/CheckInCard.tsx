import { useState } from 'react'
import { Link } from 'react-router-dom'
import { HeartPulse } from 'lucide-react'
import { checkScore } from '@/analytics/recovery'
import { Button } from '@/components/ui/Button'
import { useAppData } from '@/hooks/useAppData'
import { CheckInDialog } from './CheckInDialog'
import { fmtScore, fmtSleep } from './labels'

/** One line on the start page: ask once a day, then show the result. */
export function CheckInCard() {
  const { checkIns, today } = useAppData()
  const [open, setOpen] = useState(false)
  const c = checkIns.find((x) => x.localDate === today)
  return (
    <section className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-sm" aria-label="Kurz-Check">
      <HeartPulse size={18} className="shrink-0 text-accent" aria-hidden />
      <div className="min-w-0 flex-1">
        {c ? (
          <Link to="/erholung" className="num">
            {c.sleepMin !== null && <>Schlaf <span className="font-semibold">{fmtSleep(c.sleepMin)} h</span></>}
            {c.sleepMin !== null && checkScore(c) !== null && ' · '}
            {checkScore(c) !== null && <>Check <span className="font-semibold">{fmtScore(checkScore(c))}</span> von 5</>}
            {c.sleepMin === null && checkScore(c) === null && 'Kurz-Check eingetragen'}
          </Link>
        ) : <span className="font-medium">Wie geht's dir heute?</span>}
      </div>
      <Button size="sm" variant={c ? 'secondary' : 'primary'} onClick={() => setOpen(true)}>{c ? 'Ändern' : 'Kurz-Check'}</Button>
      {open && <CheckInDialog date={today} onClose={() => setOpen(false)} />}
    </section>
  )
}
