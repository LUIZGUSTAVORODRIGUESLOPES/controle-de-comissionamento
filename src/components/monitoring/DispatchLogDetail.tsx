import type { DispatchRecipientStatus, EmailDispatchLogEntry } from '@/services/monitoringService'

const RECIPIENT_STATUS_LABEL: Record<DispatchRecipientStatus, string> = {
  sent: 'Enviado',
  failed: 'Falhou',
  simulated: 'Simulado',
}

const ROLE_LABEL: Record<string, string> = {
  admin: 'Administrador',
  manager: 'Gerente',
  sales: 'Vendedor',
  custom: 'Externo',
}

interface DispatchLogDetailProps {
  log: EmailDispatchLogEntry
}

// Lista completa de destinatários e resultados de um disparo.
// Todo conteúdo vem do banco e é renderizado como texto (sem innerHTML).
export function DispatchLogDetail({ log }: DispatchLogDetailProps) {
  const recipients = log.recipients ?? []

  if (log.error_message) {
    return (
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase text-rose-700">Erro</p>
        <p className="text-sm text-rose-800 break-words">{log.error_message}</p>
        {recipients.length === 0 && (
          <p className="text-xs text-slate-500">Nenhum destinatário foi processado.</p>
        )}
      </div>
    )
  }

  if (recipients.length === 0) {
    return <p className="text-sm text-slate-500">Nenhum destinatário registrado neste disparo.</p>
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">Destinatários do disparo</caption>
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-600">
            <th scope="col" className="py-2 pr-3 font-semibold">
              Nome
            </th>
            <th scope="col" className="py-2 pr-3 font-semibold">
              E-mail
            </th>
            <th scope="col" className="py-2 pr-3 font-semibold">
              Papel
            </th>
            <th scope="col" className="py-2 pr-3 font-semibold">
              Resultado
            </th>
          </tr>
        </thead>
        <tbody>
          {recipients.map((r, index) => (
            <tr key={`${r.email}-${index}`} className="border-b border-slate-100 align-top">
              <td className="py-2 pr-3 text-slate-900">{r.name || '—'}</td>
              <td className="py-2 pr-3 text-slate-700 break-all">
                {r.email}
                {r.cc?.length > 0 && (
                  <span className="block text-xs text-slate-500">Cópia: {r.cc.join(', ')}</span>
                )}
              </td>
              <td className="py-2 pr-3 text-slate-700">{ROLE_LABEL[r.role] ?? r.role}</td>
              <td className="py-2 pr-3">
                <span
                  className={
                    r.status === 'failed' ? 'font-semibold text-rose-700' : 'text-slate-800'
                  }
                >
                  {RECIPIENT_STATUS_LABEL[r.status] ?? r.status}
                </span>
                {r.error && (
                  <span className="block text-xs text-rose-700 break-words">{r.error}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
