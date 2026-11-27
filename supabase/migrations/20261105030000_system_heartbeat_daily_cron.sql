-- Keep-alive do banco (Supabase free tier pausa projetos inativos ~7 dias).
-- Rotina DIÁRIA via pg_cron que escreve uma única linha em public.system_heartbeat.
-- NÃO toca em nenhuma tabela de negócio (billings, commissions, monthly_runs, customers, users).
-- Tabela de UMA linha apenas: upsert no id fixo, sem histórico acumulado.

CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE TABLE IF NOT EXISTS public.system_heartbeat (
  id integer PRIMARY KEY,
  last_beat timestamptz NOT NULL DEFAULT now(),
  beat_count integer NOT NULL DEFAULT 0
);

COMMENT ON TABLE public.system_heartbeat IS
  'Keep-alive do banco: atualizada diariamente pelo cron job system_daily_heartbeat. Uma linha apenas (id=1).';

INSERT INTO public.system_heartbeat (id, last_beat, beat_count)
VALUES (1, now(), 0)
ON CONFLICT (id) DO NOTHING;

-- RLS habilitado e nenhuma política: o cliente (anon/authenticated) não lê nem escreve.
-- A escrita pelo cron acontece com privilégio de dono (bypassa RLS, como as demais rotinas do projeto).
ALTER TABLE public.system_heartbeat ENABLE ROW LEVEL SECURITY;

-- Função executada pelo cron: SECURITY DEFINER (dono = postgres, bypassa RLS),
-- atualiza a linha fixa (id=1) e devolve o timestamp da batida.
CREATE OR REPLACE FUNCTION public.system_heartbeat_beat()
RETURNS timestamptz
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.system_heartbeat (id, last_beat, beat_count)
  VALUES (1, now(), 1)
  ON CONFLICT (id) DO UPDATE
    SET last_beat = EXCLUDED.last_beat,
        beat_count = public.system_heartbeat.beat_count + 1
  RETURNING last_beat;
$$;

-- Execução somente pelo dono (o cron roda como postgres): nenhum papel de cliente pode chamá-la.
REVOKE EXECUTE ON FUNCTION public.system_heartbeat_beat() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.system_heartbeat_beat() FROM anon;
REVOKE EXECUTE ON FUNCTION public.system_heartbeat_beat() FROM authenticated;

-- Job diário, 1 hora após a meia-noite (UTC), fora dos horários de fechamento.
SELECT cron.schedule(
  'system_daily_heartbeat',
  '0 3 * * *',
  $$SELECT public.system_heartbeat_beat();$$
) AS jobid
WHERE NOT EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'system_daily_heartbeat'
);
