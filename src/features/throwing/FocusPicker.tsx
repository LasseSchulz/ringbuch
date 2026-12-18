import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ChipMulti } from '@/components/ui/Chips'
import { FieldLabel, Input } from '@/components/ui/Form'
import { addTechniqueTag } from '@/database/repositories'
import { useAsyncAction } from '@/hooks/useAsyncAction'
import type { AppSettings } from '@/types/entities'

/** Technique focus of a session: known tags plus a field for an own one (saved for next time). */
export function FocusPicker({ settings, values, onChange }: { settings: AppSettings; values: string[]; onChange: (v: string[]) => void }) {
  const { run, busy } = useAsyncAction()
  const [text, setText] = useState('')
  const add = () =>
    run(async () => {
      if (!text.trim()) return
      const key = await addTechniqueTag(text)
      setText('')
      if (!values.includes(key)) onChange([...values, key])
    })
  const options = settings.techniqueTags.filter((o) => !o.archived || values.includes(o.key)).map((o) => ({ value: o.key, label: o.label }))
  return (
    <div>
      <FieldLabel>Technikschwerpunkte</FieldLabel>
      <ChipMulti size="sm" ariaLabel="Technikschwerpunkte" options={options} values={values} onChange={onChange} />
      <div className="mt-2 flex gap-2">
        <Input
          aria-label="Eigener Schwerpunkt"
          placeholder="Eigener Schwerpunkt"
          maxLength={60}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void add() } }}
        />
        <Button onClick={add} disabled={busy || !text.trim()}><Plus size={15} /> Hinzufügen</Button>
      </div>
    </div>
  )
}
