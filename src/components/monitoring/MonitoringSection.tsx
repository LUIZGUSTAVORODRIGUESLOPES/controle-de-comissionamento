import { HeartbeatCard } from './HeartbeatCard'
import { DispatchHistoryCard } from './DispatchHistoryCard'

// Seção "Logs & Monitoramento" da tela de Configurações (somente admin e gerente).
export function MonitoringSection() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Logs & Monitoramento</h2>
        <p className="text-sm text-slate-500">
          Acompanhe os disparos de relatórios por e-mail e a saúde do sistema.
        </p>
      </div>
      <HeartbeatCard />
      <DispatchHistoryCard />
    </div>
  )
}
