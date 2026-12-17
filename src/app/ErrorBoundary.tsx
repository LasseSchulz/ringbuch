import { Component, type ReactNode } from 'react'

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6 text-sm">
        <h1 className="text-lg font-semibold">Etwas ist schiefgelaufen</h1>
        <p className="text-fg-2">Deine Daten sind sicher in der lokalen Datenbank gespeichert. Lade die App neu. Wenn der Fehler bleibt, erstelle über „Datenverwaltung“ ein Backup.</p>
        <pre className="overflow-auto rounded-lg bg-surface-2 p-3 text-xs text-fg-2">{this.state.error.message}</pre>
        <button className="h-10 rounded-lg bg-accent font-medium text-white" onClick={() => location.reload()}>Neu laden</button>
      </div>
    )
  }
}
