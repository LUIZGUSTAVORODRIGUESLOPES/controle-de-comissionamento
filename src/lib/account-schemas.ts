import { z } from 'zod'

/**
 * Schemas para a alteração de e-mail/senha pelo administrador no UserModal.
 *
 * E-mail: validação de formato; a duplicidade é checada no servidor
 * (Edge Function, tanto no auth quanto no perfil) e o erro volta como toast.
 *
 * Senha definida pelo admin: mínimo de 6 caracteres (padrão do pedido),
 * com confirmação obrigatória.
 */
export const adminEditEmailSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'E-mail corporativo é obrigatório')
    .email('Formato de e-mail inválido'),
})

export const adminSetPasswordSchema = z
  .object({
    newPassword: z
      .string()
      .min(6, 'A senha deve conter no mínimo 6 caracteres')
      .max(72, 'A senha deve conter no máximo 72 caracteres'),
    confirmPassword: z.string().min(1, 'Confirmação de senha é obrigatória'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'As senhas não coincidem',
    path: ['confirmPassword'],
  })

export type AdminSetPasswordFormData = z.infer<typeof adminSetPasswordSchema>
