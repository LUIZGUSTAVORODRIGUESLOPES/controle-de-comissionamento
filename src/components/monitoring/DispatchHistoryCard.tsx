import { useEffect, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { History, Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  DISPATCH_LOG_LIMIT,
  listEmailDispatchLogs,
  type DispatchLogStatus,
  type EmailDispatchLogEntry,
} from '@/services/monitoringService'
import { DispatchLogDetail } from './DispatchLogDetail'

const STATUS_LABEL: Record<DispatchLogStatus, string> = {
  sent: 'Enviado',
  partial: 'Parcial',
  failed: 'Falhou',
  simulated: 'Simulado',
  error: 'Erro',
}

const STATUS_CLASS: Record<DispatchLogStatus, string> = {
  sent: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  partial: 'bg-amber-50 text-amber-800 border-amber-200',
  failed: 'bg-rose-50 text-rose-800 border-rose-200',
  simulated: 'bg-slate-100 text-slate-700 border-slate-300',
  error: 'bg-rose-50 text-rose-800 border-rose-200',
}

const VIEW_LABEL: Record<string, string> = {
  summary: 'Resumida',
  detailed: 'Detalhada',
}

export function DispatchHistoryCard() {
  const [logs, setLogs] = useState<EmailDispatchLogEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    listEmailDispatchLogs(DISPATCH_LOG_LIMIT)
      .then((data) => {
        if (active) setLogs(data)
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

  return (
    <Card className="border-slate-200 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
          <History className="h-5 w-5 text-[#0F766E]" />
          <span>Histórico de disparos de e-mail</span>
        </CardTitle>
        <CardDescription className="text-xs text-slate-500">
          Os {DISPATCH_LOG_LIMIT} disparos mais recentes, do mais novo para o mais antigo. Abra um
          disparo para ver cada destinatário e o resultado do envio.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <p role="status" className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Carregando histórico…
          </p>
        ) : error ? (
          <p role="alert" className="text-sm text-rose-700">
            Não foi possível carregar o histórico: {error}
          </p>
        ) : logs.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhum disparo de e-mail registrado ainda.</p>
        ) : (
          <ul className="space-y-2">
            {logs.map((log) => {
              const isOpen = expandedId === log.id
              const when = format(parseISO(log.created_at), "dd/MM/yyyy 'às' HH:mm", {
                locale: ptBR,
              })
              return (
                <li key={log.id} className="rounded-lg border border-slate-200 bg-white">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-3">
                    <div className="flex-1 min-w-0 space-y-1">
                      <p className="text-sm font-semibold text-slate-900">
                        <time dateTime={log.created_at}>{when}</time>
                        <span className="font-normal text-slate-600">
                          {' '}
                          · {log.triggered_by_name || 'Usuário desconhecido'}
                        </span>
                      </p>
                      <p className="text-xs text-slate-600">
                        Competência: {log.competence || '—'} · Visão:{' '}
                        {VIEW_LABEL[log.view_type ?? ''] ?? '—'} · Período:{' '}
                        {log.time_mode === 'period'
                          ? 'Período'
                          : log.time_mode === 'month'
                            ? 'Mês'
                            : '—'}
                        {typeof log.filters?.userFilterLabel === 'string' &&
                          ` · Filtro: ${log.filters.userFilterLabel}`}
                      </p>
                      <p className="text-xs text-slate-600">
                        {log.sent_count} enviado(s) · {log.failed_count} com falha ·{' '}
                        {log.total_recipients} destinatário(s)
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className={STATUS_CLASS[log.status]}>
                        {STATUS_LABEL[log.status] ?? log.status}
                      </Badge>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-expanded={isOpen}
                        aria-controls={`dispatch-detail-${log.id}`}
                        onClick={() => setExpandedId(isOpen ? null : log.id)}
                      >
                        {isOpen ? 'Ocultar detalhes' : 'Ver detalhes'}
                      </Button>
                    </div>
                  </div>
                  {isOpen && (
                    <div id={`dispatch-detail-${log.id}`} className="border-t border-slate-200 p-3">
                      <DispatchLogDetail log={log} />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
