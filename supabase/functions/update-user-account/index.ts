import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

/**
 * update-user-account
 *
 * Altera e-mail e/ou senha de um usuário de forma CONSISTENTE entre
 * auth.users (Supabase Auth) e public.users (perfil), usando service role.
 * Regras:
 *  - Chamador precisa estar autenticado (JWT válido) e ter perfil `admin`
 *    na tabela public.users.
 *  - Bloqueia e-mails duplicados (checa auth.users e public.users).
 *  - Atualiza o auth PRIMEIRO; só persiste o perfil se o auth succeeded.
 *    Se a gravação do perfil falhar, tenta REVERTER o e-mail no auth.
 *  - Registra auditoria em public.user_account_audit (best-effort).
 *  - Nunca mexe em dados financeiros (commissions/billings/monthly_runs).
 */

interface RequestPayload {
  user_id?: string
  new_email?: string
  new_password?: string
  must_change_password?: boolean
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders },
  })
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return json({ error: 'Configuração do servidor incompleta (service role).' }, 500)
    }

    // 1. Validar JWT do chamador (admin autenticado)
    const authHeader = req.headers.get('Authorization') ?? ''
    if (!authHeader) {
      return json({ error: 'Autorização necessária. Cabeçalho ausente.' }, 401)
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const {
      data: { user: callerUser },
      error: callerError,
    } = await authClient.auth.getUser()

    if (callerError || !callerUser) {
      return json({ error: 'Sessão do chamador inválida ou expirada.' }, 401)
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    // 2. Verificar privilégios: apenas admin na tabela pública
    const { data: callerProfile, error: profileErr } = await adminClient
      .from('users')
      .select('role')
      .eq('id', callerUser.id)
      .single()

    if (profileErr || !callerProfile || callerProfile.role !== 'admin') {
      return json(
        {
          error:
            'Acesso negado. Apenas Administradores podem alterar e-mail e senha de utilizadores.',
        },
        403,
      )
    }

    // 3. Payload
    const body: RequestPayload = await req.json()
    const targetUserId = body.user_id?.trim()
    const newEmail = body.new_email?.trim().toLowerCase()
    const newPassword = body.new_password

    if (!targetUserId) {
      return json({ error: 'Parâmetro obrigatório ausente: user_id.' }, 400)
    }
    if (!newEmail && !newPassword) {
      return json({ error: 'Informe um novo e-mail e/ou uma nova senha.' }, 400)
    }
    if (newEmail && !EMAIL_RE.test(newEmail)) {
      return json({ error: 'Formato de e-mail inválido.' }, 400)
    }
    if (newPassword !== undefined && newPassword !== null && newPassword.length < 6) {
      return json({ error: 'A nova senha deve conter no mínimo 6 caracteres.' }, 400)
    }

    // Bloquear auto-alteração de conta: o admin não pode trocar o próprio e-mail/senha por aqui.
    if (targetUserId === callerUser.id) {
      return json(
        {
          error:
            'Você não pode alterar o e-mail ou a senha da sua própria conta por este caminho. Utilize a área de perfil / "Alterar Senha".',
        },
        403,
      )
    }

    // 4. Carregar alvo no auth e no perfil
    const { data: targetAuth, error: targetAuthErr } =
      await adminClient.auth.admin.getUserById(targetUserId)

    if (targetAuthErr || !targetAuth?.user) {
      return json({ error: 'Utilizador de autenticação não encontrado.' }, 404)
    }

    const { data: targetProfile, error: targetProfileErr } = await adminClient
      .from('users')
      .select('id, email, name')
      .eq('id', targetUserId)
      .single()

    if (targetProfileErr || !targetProfile) {
      return json({ error: 'Perfil público do utilizador não encontrado.' }, 404)
    }

    const oldEmail = String(targetProfile.email ?? '').toLowerCase()

    const emailChanged = !!newEmail && newEmail !== oldEmail
    const passwordChanged = !!newPassword

    if (!emailChanged && !passwordChanged) {
      return json({ error: 'Nenhuma alteração detectada: o e-mail informado já é o atual.' }, 400)
    }

    // 5. Checagem de duplicidade de e-mail (auth + perfil)
    if (emailChanged) {
      const { data: dupProfile } = await adminClient
        .from('users')
        .select('id')
        .ilike('email', newEmail!)
        .neq('id', targetUserId)
        .maybeSingle()

      if (dupProfile) {
        return json({ error: 'Este e-mail já está em uso por outro utilizador.' }, 409)
      }

      const { data: dupList, error: dupAuthErr } = await adminClient.auth.admin.listUsers({
        perPage: 1000,
        page: 1,
      })

      if (dupAuthErr) {
        return json({ error: 'Falha ao verificar duplicidade de e-mail no auth.' }, 500)
      }

      const dupAuth = dupList?.users?.find(
        (u) => (u.email ?? '').toLowerCase() === newEmail && u.id !== targetUserId,
      )
      if (dupAuth) {
        return json({ error: 'Este e-mail já está em uso por outro utilizador.' }, 409)
      }
    }

    // 6. Atualizar AUTH primeiro (e-mail e/ou senha) — single atomic call
    const authUpdate: Record<string, unknown> = {}
    if (emailChanged) authUpdate.email = newEmail
    if (passwordChanged) authUpdate.password = newPassword

    const { error: authUpdateErr } = await adminClient.auth.admin.updateUserById(
      targetUserId,
      authUpdate,
    )

    if (authUpdateErr) {
      // Erros comuns traduzidos para mensagens amigáveis
      const raw = authUpdateErr.message || ''
      let friendly = 'Falha ao atualizar o utilizador na autenticação.'
      if (raw.toLowerCase().includes('already') || raw.includes('duplicate')) {
        friendly = 'Este e-mail já está em uso por outro utilizador.'
      } else if (raw.toLowerCase().includes('password')) {
        friendly = 'A senha informada não é aceita pela autenticação.'
      } else if (raw.toLowerCase().includes('not found')) {
        friendly = 'Utilizador de autenticação não encontrado.'
      }
      return json({ error: friendly }, 400)
    }

    // 7. Persistir o perfil público SOMENTE se o auth succeeded.
    const profileUpdate: Record<string, unknown> = {}
    if (emailChanged) profileUpdate.email = newEmail
    if (passwordChanged && body.must_change_password !== undefined) {
      profileUpdate.must_change_password = body.must_change_password
    }

    if (Object.keys(profileUpdate).length > 0) {
      const { error: profileUpdateErr } = await adminClient
        .from('users')
        .update(profileUpdate)
        .eq('id', targetUserId)

      if (profileUpdateErr) {
        // Reverter o e-mail no auth para nunca deixar os dois lugares divergentes.
        // (A senha nunca fica divergente: o auth é a fonte única de senha.)
        if (emailChanged) {
          const { error: revertErr } = await adminClient.auth.admin.updateUserById(targetUserId, {
            email: oldEmail,
          })

          return json(
            {
              error: revertErr
                ? `Falha crítica: o e-mail foi alterado na autenticação, mas o perfil não pôde ser gravado (${profileUpdateErr.message}) e a reversão também falhou (${revertErr.message}). Contate o suporte.`
                : `Falha ao gravar o perfil público (${profileUpdateErr.message}); a alteração foi revertida para manter consistência.`,
            },
            500,
          )
        }

        return json({ error: `Falha ao atualizar o perfil (${profileUpdateErr.message}).` }, 500)
      }
    }

    // 8. Auditoria (best-effort: não bloqueia a operação)
    try {
      const { data: callerEmailData } = await adminClient
        .from('users')
        .select('email')
        .eq('id', callerUser.id)
        .single()

      if (emailChanged) {
        await adminClient.from('user_account_audit').insert({
          target_user_id: targetUserId,
          target_email: newEmail,
          performed_by: callerUser.id,
          performed_by_email: callerEmailData?.email ?? '',
          action: 'email_change',
          old_email: oldEmail,
          new_email: newEmail,
        })
      }
      if (passwordChanged) {
        await adminClient.from('user_account_audit').insert({
          target_user_id: targetUserId,
          target_email: newEmail ?? oldEmail,
          performed_by: callerUser.id,
          performed_by_email: callerEmailData?.email ?? '',
          action: 'password_change',
          old_email: oldEmail,
          new_email: newEmail ?? null,
        })
      }
    } catch (auditErr) {
      console.warn('Falha ao gravar auditoria de conta:', auditErr)
    }

    return json({
      success: true,
      user: { id: targetUserId, email: newEmail ?? oldEmail },
      message: emailChanged
        ? 'E-mail atualizado com sucesso na autenticação e no perfil. O utilizador já pode entrar com o novo e-mail.'
        : 'Senha atualizada com sucesso.',
    })
  } catch (err: any) {
    console.error('Erro na função update-user-account:', err)
    return json({ error: err?.message || 'Erro interno no servidor.' }, 500)
  }
})
