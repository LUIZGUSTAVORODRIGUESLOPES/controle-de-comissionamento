-- ============================================================
-- DIAGNÓSTICO: Richarlles sem comissão na competência 2026-11
-- Executar no SQL Editor do Supabase (somente leitura).
-- NÃO altera nenhum dado. Rodar na ordem e comparar com Wilson.
-- ============================================================

-- 0. IDs e estado básico dos vendedores
SELECT id, name, role, is_active, fixed_salary
FROM public.users
WHERE name ILIKE '%richarlles%' OR name ILIKE '%wilson%';

-- 1. HIPÓTESE 1 — Vínculos em customer_users (inclui inativos e hard-deletados não aparecem)
SELECT cu.id, cu.customer_id, c.name AS cliente, c.is_active AS cliente_ativo,
       c.origin AS origem_cliente, c.no_commission_flag,
       cu.commission_type, cu.valid_from, cu.valid_until,
       u.is_active AS vendedor_ativo
FROM public.customer_users cu
JOIN public.customers c ON c.id = cu.customer_id
JOIN public.users u ON u.id = cu.user_id
WHERE cu.user_id IN (
  SELECT id FROM public.users WHERE name ILIKE '%richarlles%'
)
ORDER BY cu.valid_from;

-- 1b. Comparação: vínculos do Wilson (referência que calculou bem)
SELECT cu.id, c.name AS cliente, c.origin, c.no_commission_flag,
       cu.commission_type, cu.valid_from, cu.valid_until
FROM public.customer_users cu
JOIN public.customers c ON c.id = cu.customer_id
WHERE cu.user_id IN (SELECT id FROM public.users WHERE name ILIKE '%wilson%')
ORDER BY cu.valid_from;

-- 2. HIPÓTESE 2 — Perfis de comissão e vigências (lacuna ou vigência expirada em 2026-11)
SELECT p.id, p.type, p.is_active, p.valid_from, p.valid_until,
       p.default_percentage_year_1, p.default_percentage_year_2_plus, p.setup_fee_percentage,
       CASE
         WHEN p.is_active = false THEN 'INATIVO'
         WHEN p.valid_until IS NOT NULL AND to_char(p.valid_until,'YYYY-MM') < '2026-11' THEN 'EXPIRADO ANTES DE 2026-11'
         WHEN to_char(p.valid_from,'YYYY-MM') > '2026-11' THEN 'COMEÇA DEPOIS DE 2026-11 (LACUNA)'
         ELSE 'COBRE 2026-11'
       END AS diagnostico_vigencia
FROM public.commission_profiles p
WHERE p.user_id IN (SELECT id FROM public.users WHERE name ILIKE '%richarlles%')
ORDER BY p.type, p.valid_from;

-- 3. HIPÓTESE 3 — Billings de novembro para clientes da carteira de Richarlles
--    (vínculo válido na competência, qualquer estado de is_active)
SELECT b.id, c.name AS cliente, c.origin, c.no_commission_flag,
       b.gross_amount, b.net_amount,
       cu.commission_type, cu.valid_from AS vinculo_de, cu.valid_until AS vinculo_ate,
       CASE
         WHEN b.gross_amount <= 0 THEN 'BILLING ZERO (expurgado no relatório)'
         WHEN cu.valid_until IS NOT NULL AND to_char(cu.valid_until,'YYYY-MM') < '2026-11' THEN 'VÍNCULO EXPIRADO'
         WHEN to_char(cu.valid_from,'YYYY-MM') > '2026-11' THEN 'VÍNCULO COMEÇA DEPOIS'
         ELSE 'VÍNCULO OK'
       END AS diagnostico_billing
FROM public.billings b
JOIN public.monthly_runs mr ON mr.id = b.monthly_run_id
JOIN public.customers c ON c.id = b.customer_id
JOIN public.customer_users cu ON cu.customer_id = c.id
WHERE to_char(mr.month_year, 'YYYY-MM') = '2026-11'
  AND cu.user_id IN (SELECT id FROM public.users WHERE name ILIKE '%richarlles%');

-- 3b. Quantas linhas de comissão foram geradas por vendedor em novembro
--     (confirma se Richarlles tem 0 linhas, ou linhas com valor 0)
SELECT u.name, COUNT(*) AS qtd_linhas,
       SUM(c.commission_amount) AS total_comissao,
       SUM(CASE WHEN c.commission_amount = 0 THEN 1 ELSE 0 END) AS linhas_zeradas
FROM public.commissions c
JOIN public.billings b ON b.id = c.billing_id
JOIN public.monthly_runs mr ON mr.id = b.monthly_run_id
JOIN public.users u ON u.id = c.user_id
WHERE to_char(mr.month_year, 'YYYY-MM') = '2026-11'
GROUP BY u.name
ORDER BY total_comissao DESC;

-- 3c. Idem para setembro e outubro (baseline de comparação)
SELECT to_char(mr.month_year, 'YYYY-MM') AS competencia, u.name,
       COUNT(*) AS qtd_linhas, SUM(c.commission_amount) AS total_comissao
FROM public.commissions c
JOIN public.billings b ON b.id = c.billing_id
JOIN public.monthly_runs mr ON mr.id = b.monthly_run_id
JOIN public.users u ON u.id = c.user_id
WHERE to_char(mr.month_year, 'YYYY-MM') IN ('2026-09', '2026-10')
GROUP BY 1, 2
ORDER BY 1, 3 DESC;

-- 4. HIPÓTESE 4 — Origem do cliente x tipo do vínculo em novembro
--    (vínculo inbound em cliente outbound => perfil errado; sem perfil ativo => zero)
SELECT c.name AS cliente, c.origin AS origem_cliente, cu.commission_type AS tipo_vinculo,
       b.gross_amount,
       CASE WHEN c.origin <> cu.commission_type THEN 'ORIGEM x TIPO DIVERGEM' ELSE 'OK' END AS diagnostico_origem
FROM public.billings b
JOIN public.monthly_runs mr ON mr.id = b.monthly_run_id
JOIN public.customers c ON c.id = b.customer_id
JOIN public.customer_users cu ON cu.customer_id = c.id
WHERE to_char(mr.month_year, 'YYYY-MM') = '2026-11'
  AND cu.user_id IN (SELECT id FROM public.users WHERE name ILIKE '%richarlles%');

-- 5. HIPÓTESE 5 — Degrauação 2º ano: perfil outbound com year_2_plus = 0
--    (clientes com start_date > 12 meses atrás da competência recebem 0%)
SELECT p.type, p.default_percentage_year_1, p.default_percentage_year_2_plus, p.setup_fee_percentage,
       CASE WHEN p.type = 'outbound' AND COALESCE(p.default_percentage_year_2_plus, 0) = 0
            THEN 'ATENÇÃO: OUTBOUND 2º ANO = 0% => COMISSÃO LEGÍTIMA R$ 0'
            ELSE 'OK' END AS alerta
FROM public.commission_profiles p
WHERE p.user_id IN (SELECT id FROM public.users WHERE name ILIKE '%richarlles%')
  AND p.is_active = true;

-- 5b. Clientes da carteira dele com start_date anterior a 2025-11 (entrariam no 2º ano/2% em 2026-11)
SELECT c.name, c.origin, c.start_date,
       CASE WHEN c.start_date < '2025-11-01' THEN '2º ANO (year_2_plus)' ELSE '1º ANO (year_1)' END AS faixa_aplicavel
FROM public.customers c
JOIN public.customer_users cu ON cu.customer_id = c.id
WHERE cu.user_id IN (SELECT id FROM public.users WHERE name ILIKE '%richarlles%')
ORDER BY c.start_date;

-- 6. HIPÓTESE 6 — Linhas de comissão existentes (mesmo zeradas) para Richarlles em novembro
--    Se retornar linhas com 0 => motor calculou, valor zerado é regra/cadastro.
--    Se retornar NADA  => vínculo/perfil não cobriu a competência no momento do processamento.
SELECT c.id, c.commission_amount, c.billing_id, b.gross_amount,
       c.calculation_details
FROM public.commissions c
JOIN public.billings b ON b.id = c.billing_id
JOIN public.monthly_runs mr ON mr.id = b.monthly_run_id
WHERE to_char(mr.month_year, 'YYYY-MM') = '2026-11'
  AND c.user_id IN (SELECT id FROM public.users WHERE name ILIKE '%richarlles%');
