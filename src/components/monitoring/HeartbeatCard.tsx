import { useEffect, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { Activity, Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  getHeartbeatHealth,
  getSystemHeartbeat,
  type HeartbeatHealth,
  type SystemHeartbeat,
} from '@/services/monitoringService'

const HEALTH_LABEL: Record<HeartbeatHealth, string> = {
  healthy: 'Saudável',
  warning: 'Atenção',
  critical: 'Crítico',
}

const HEALTH_CLASS: Record<HeartbeatHealth, string> = {
  healthy: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  critical: 'bg-rose-50 text-rose-800 border-rose-200',
}

const HEALTH_HINT: Record<HeartbeatHealth, string> = {
  healthy: 'Última batida há menos de 3 dias.',
  warning: 'Última batida entre 3 e 7 dias atrás.',
  critical: 'Última batida há mais de 7 dias ou nenhuma batida registrada.',
}

export function HeartbeatCard() {
  const [heartbeat, setHeartbeat] = useState<SystemHeartbeat | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    getSystemHeartbeat()
      .then((data) => {
        if (active) setHeartbeat(data)
      })
      .catch((err: Error) => {
        if (active) setError(err.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const lastBeat = heartbeat?.last_beat ?? null
  const health = getHeartbeatHealth(lastBeat)
  const lastBeatLabel = lastBeat
    ? format(parseISO(lastBeat), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })
    : 'Nenhuma batida registrada'

  return (
    <Card className="border-slate-200 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Activity className="h-5 w-5 text-[#0F766E]" />
          <span>Última batida do sistema</span>
        </CardTitle>
        <CardDescription className="text-xs text-slate-500">
          Uma rotina diária grava uma batida no banco para manter o Supabase (plano gratuito) ativo
          e evitar a pausa do projeto por inatividade.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <p role="status" className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Carregando batida do sistema…
          </p>
        ) : error ? (
          <p role="alert" className="text-sm text-rose-700">
            Não foi possível carregar a batida do sistema: {error}
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase text-slate-600">Última batida</p>
              <p className="text-sm font-medium text-slate-900">{lastBeatLabel}</p>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase text-slate-600">Total de batidas</p>
              <p className="text-sm font-medium text-slate-900">
                {heartbeat ? heartbeat.beat_count.toLocaleString('pt-BR') : '0'}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase text-slate-600">Saúde</p>
              <Badge variant="outline" className={`gap-1 ${HEALTH_CLASS[health]}`}>
                {HEALTH_LABEL[health]}
              </Badge>
              <p className="text-xs text-slate-500">{HEALTH_HINT[health]}</p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
