import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'

const B = ({ children }: { children: string }) => <span className="font-medium text-fg">{children}</span>

/** How to build the Apple shortcut once. A web app cannot read Apple Health itself. */
export function HealthGuide({ onClose }: { onClose: () => void }) {
  return (
    <Dialog open onClose={onClose} title="Schlaf von der Apple Watch" description="Einmal einrichten, dauert etwa 5 Minuten." footer={<Button onClick={onClose}>Schließen</Button>}>
      <div className="space-y-4 text-sm text-fg-2">
        <p>Apple lässt Web-Apps nicht direkt in die Health-App schauen. Ein eigener Kurzbefehl kopiert deinen Schlaf, und du fügst ihn hier ein.</p>
        <ol className="list-decimal space-y-2.5 pl-5">
          <li>Öffne auf dem iPhone die App <B>Kurzbefehle</B> und tippe auf das Plus.</li>
          <li>Suche nach „Health“ und füge die Aktion zum <B>Suchen von Health-Messungen</B> hinzu. Stelle den Typ auf <B>Schlaf</B> und das Startdatum auf <B>in den letzten 2 Tagen</B>.</li>
          <li>Füge <B>Wiederholen mit jedem</B> hinzu.</li>
          <li>Füge die Aktion <B>Text</B> hinzu und ziehe sie in die Wiederholung. Setze dort dreimal die Variable <B>Objekt wiederholen</B> ein, jeweils mit einem Leerzeichen dazwischen. Tippe jede an und wähle der Reihe nach <B>Wert</B>, <B>Startdatum</B> und <B>Enddatum</B>. Bei den beiden Daten muss auch die Uhrzeit dabei sein.</li>
          <li>Füge ganz unten, nach der Wiederholung, <B>In die Zwischenablage kopieren</B> hinzu. Dort muss <B>Wiederholungsergebnisse</B> stehen.</li>
          <li>Nenne den Kurzbefehl „Schlaf“ und lege ihn auf den Home-Bildschirm. Beim ersten Start fragt das iPhone nach dem Zugriff auf deine Schlafdaten.</li>
        </ol>
        <p><B>Jeden Morgen:</B> Kurzbefehl antippen, RINGBUCH öffnen, im Kurz-Check auf „Schlaf einfügen“ tippen.</p>
        <p className="text-xs text-fg-3">Je nach iOS-Version heißen einzelne Punkte etwas anders. Du kannst die Stunden auch immer von Hand eintragen.</p>
      </div>
    </Dialog>
  )
}
