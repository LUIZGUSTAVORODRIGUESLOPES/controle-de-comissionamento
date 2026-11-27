// Registro de cada disparo de relatório por e-mail (public.email_dispatch_log).
// Gravado com service role pela Edge Function. Nunca lança erro: falha de gravação
// só vai para o console, para não derrubar a resposta ao usuário.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

export type DispatchLogStatus = 'sent' | 'partial' | 'failed' | 'simulated' | 'error'
export type DispatchRecipientStatus = 'sent' | 'failed' | 'simulated'

export interface DispatchLogRecipient {
  name: string
  email: string
  cc: string[]
  role: string
  status: DispatchRecipientStatus
  error?: string
}

export interface DispatchLogDraft {
  triggered_by: string
  triggered_by_name: string
  triggered_by_email: string
  competence: string | null
  view_type: 'summary' | 'detailed' | null
  time_mode: string | null
  filters: Record<string, unknown>
}

interface PlanLike {
  recipientName: string
  to: string[]
  cc: string[]
}

// Une cada item do plano de envio ao seu resultado (mesma ordem do plano).
export function toLogRecipients(
  plan: PlanLike[],
  results: Array<{ status: DispatchRecipientStatus; error?: string }>,
  roleOf: (email: string) => string,
): DispatchLogRecipient[] {
  return plan.map((item, i) => ({
    name: item.recipientName,
    email: item.to.join(', '),
    cc: item.cc,
    role: roleOf(item.to[0] ?? ''),
    status: results[i]?.status ?? 'failed',
    error: results[i]?.error,
  }))
}

export async function persistDispatchLog(
  client: SupabaseClient,
  draft: DispatchLogDraft,
  status: DispatchLogStatus,
  recipients: DispatchLogRecipient[] = [],
  errorMessage?: string,
): Promise<void> {
  try {
    const { error } = await client.from('email_dispatch_log').insert({
      ...draft,
      status,
      recipients,
      total_recipients: recipients.length,
      sent_count: recipients.filter((r) => r.status === 'sent').length,
      failed_count: recipients.filter((r) => r.status === 'failed').length,
      error_message: errorMessage ?? null,
    })
    if (error) console.error('Falha ao gravar email_dispatch_log:', error)
  } catch (err) {
    console.error('Exceção ao gravar email_dispatch_log:', err)
  }
}
