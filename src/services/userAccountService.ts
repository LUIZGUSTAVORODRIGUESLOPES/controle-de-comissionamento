import { supabase } from '@/lib/supabase/client'

/**
 * Altera e-mail e/ou senha de um usuário via Edge Function `update-user-account`
 * (service role no backend). A alteração é aplicada de forma CONSISTENTE entre
 * auth.users (Supabase Auth) e public.users (perfil) — em caso de falha no
 * perfil, o e-mail é revertido no auth. Nunca toca em dados financeiros.
 */
export interface UpdateUserAccountParams {
  userId: string
  newEmail?: string
  newPassword?: string
  mustChangePassword?: boolean
}

export async function updateUserAccount({
  userId,
  newEmail,
  newPassword,
  mustChangePassword,
}: UpdateUserAccountParams): Promise<{ message: string; email: string }> {
  const payload: Record<string, unknown> = { user_id: userId }
  if (newEmail && newEmail.trim()) payload.new_email = newEmail.trim()
  if (newPassword) payload.new_password = newPassword
  if (mustChangePassword !== undefined) payload.must_change_password = mustChangePassword

  const { data, error } = await supabase.functions.invoke('update-user-account', {
    body: payload,
  })

  if (data?.error) {
    throw new Error(data.error)
  }
  if (error) {
    throw new Error(error.message || 'Falha na comunicação com a função administrativa.')
  }
  if (!data?.success) {
    throw new Error('A função administrativa não confirmou a alteração.')
  }

  return {
    message: data.message || 'Alterações salvas com sucesso.',
    email: data.user?.email ?? newEmail ?? '',
  }
}
