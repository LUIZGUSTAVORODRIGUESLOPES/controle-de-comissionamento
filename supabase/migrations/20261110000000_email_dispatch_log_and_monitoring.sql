-- Logs & Monitoramento
-- 1. Histórico de disparos de relatórios por e-mail (tabela nova, gravada pela Edge Function send-reports).
-- 2. Leitura do keep-alive (public.system_heartbeat) para admin/manager.
-- Não altera billings, commissions, monthly_runs, customers nem users.
-- Idempotente: pode ser aplicada mais de uma vez.

-- =====================================================================
-- TABLE: public.email_dispatch_log
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.email_dispatch_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  triggered_by uuid NOT NULL,
  triggered_by_name text NOT NULL,
  triggered_by_email text NOT NULL DEFAULT '',
  competence text,
  view_type text CHECK (view_type IN ('summary', 'detailed')),
  time_mode text,
  filters jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL CHECK (status IN ('sent', 'partial', 'failed', 'simulated', 'error')),
  recipients jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_recipients integer NOT NULL DEFAULT 0,
  sent_count integer NOT NULL DEFAULT 0,
  failed_count integer NOT NULL DEFAULT 0,
  error_message text
);

CREATE INDEX IF NOT EXISTS idx_email_dispatch_log_created_at
  ON public.email_dispatch_log (created_at DESC);

ALTER TABLE public.email_dispatch_log ENABLE ROW LEVEL SECURITY;

-- Leitura e inserção: apenas admin e manager (função SECURITY DEFINER já existente).
-- Sem políticas de UPDATE/DELETE: o histórico não pode ser alterado pelo cliente.
DROP POLICY IF EXISTS "manager_admin_read_email_dispatch_log" ON public.email_dispatch_log;
CREATE POLICY "manager_admin_read_email_dispatch_log" ON public.email_dispatch_log
  FOR SELECT TO authenticated
  USING (public.is_manager_or_admin());

DROP POLICY IF EXISTS "manager_admin_insert_email_dispatch_log" ON public.email_dispatch_log;
CREATE POLICY "manager_admin_insert_email_dispatch_log" ON public.email_dispatch_log
  FOR INSERT TO authenticated
  WITH CHECK (public.is_manager_or_admin());

REVOKE UPDATE, DELETE ON public.email_dispatch_log FROM anon, authenticated;

-- =====================================================================
-- TABLE: public.system_heartbeat (somente leitura para admin/manager)
-- =====================================================================
-- A tabela já tem RLS ativo e sem políticas (cron grava como dono).
DROP POLICY IF EXISTS "manager_admin_read_system_heartbeat" ON public.system_heartbeat;
CREATE POLICY "manager_admin_read_system_heartbeat" ON public.system_heartbeat
  FOR SELECT TO authenticated
  USING (public.is_manager_or_admin());
