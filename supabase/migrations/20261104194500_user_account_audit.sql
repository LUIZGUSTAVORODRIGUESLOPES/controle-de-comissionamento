-- Auditoria simples de alterações de conta (e-mail / senha) feitas por administradores.
-- Tabela nova, não toca em nenhum dado financeiro (billings, commissions, monthly_runs intactos).

CREATE TABLE IF NOT EXISTS public.user_account_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_user_id uuid NOT NULL,
  target_email text NOT NULL,
  performed_by uuid NOT NULL,
  performed_by_email text NOT NULL,
  action text NOT NULL CHECK (action IN ('email_change', 'password_change')),
  old_email text,
  new_email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_account_audit_target
  ON public.user_account_audit (target_user_id, created_at DESC);

-- Escrita: apenas a service role (Edge Function) grava — nenhum acesso direto pelo cliente.
-- Leitura: apenas administradores autenticados podem consultar o histórico.
DROP POLICY IF EXISTS "admin_read_user_account_audit" ON public.user_account_audit;
CREATE POLICY "admin_read_user_account_audit" ON public.user_account_audit
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "block_client_writes_user_account_audit" ON public.user_account_audit;
CREATE POLICY "block_client_writes_user_account_audit" ON public.user_account_audit
  FOR INSERT TO authenticated
  WITH CHECK (false);

DROP POLICY IF EXISTS "block_update_user_account_audit" ON public.user_account_audit;
CREATE POLICY "block_update_user_account_audit" ON public.user_account_audit
  FOR UPDATE TO authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS "block_delete_user_account_audit" ON public.user_account_audit;
CREATE POLICY "block_delete_user_account_audit" ON public.user_account_audit
  FOR DELETE TO authenticated
  USING (false);
