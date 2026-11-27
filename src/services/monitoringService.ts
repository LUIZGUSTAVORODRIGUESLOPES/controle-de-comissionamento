import { db } from '@/lib/supabase/db'

// Leitura do histórico de disparos e do keep-alive (somente admin/manager, via RLS).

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

export interface EmailDispatchLogEntry {
  id: string
  created_at: string
  triggered_by: string
  triggered_by_name: string
  triggered_by_email: string
  competence: string | null
  view_type: 'summary' | 'detailed' | null
  time_mode: string | null
  filters: Record<string, unknown> | null
  status: DispatchLogStatus
  recipients: DispatchLogRecipient[] | null
  total_recipients: number
  sent_count: number
  failed_count: number
  error_message: string | null
}

export const DISPATCH_LOG_LIMIT = 50

export async function listEmailDispatchLogs(
  limit: number = DISPATCH_LOG_LIMIT,
): Promise<EmailDispatchLogEntry[]> {
  const { data, error } = await db
    .from('email_dispatch_log')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) {
    throw new Error(error.message || 'Falha ao carregar o histórico de disparos.')
  }
  return (data ?? []) as EmailDispatchLogEntry[]
}

export interface SystemHeartbeat {
  last_beat: string
  beat_count: number
}

export async function getSystemHeartbeat(): Promise<SystemHeartbeat | null> {
  const { data, error } = await db
    .from('system_heartbeat')
    .select('last_beat, beat_count')
    .eq('id', 1)
    .maybeSingle()

  if (error) {
    throw new Error(error.message || 'Falha ao carregar a última batida do sistema.')
  }
  return (data ?? null) as SystemHeartbeat | null
}

export type HeartbeatHealth = 'healthy' | 'warning' | 'critical'

// Verde: menos de 3 dias. Amarelo: de 3 a 7 dias. Vermelho: mais de 7 dias ou sem batida.
export function getHeartbeatHealth(
  lastBeat: string | null,
  now: Date = new Date(),
): HeartbeatHealth {
  if (!lastBeat) return 'critical'
  const last = new Date(lastBeat).getTime()
  if (Number.isNaN(last)) return 'critical'
  const days = (now.getTime() - last) / 86_400_000
  if (days < 3) return 'healthy'
  if (days <= 7) return 'warning'
  return 'critical'
}
