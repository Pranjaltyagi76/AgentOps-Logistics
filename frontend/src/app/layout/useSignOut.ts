import { useNavigate } from 'react-router'

import { useAuth } from '@/app/auth/context'

export function useSignOut() {
  const { logout } = useAuth()
  const navigate = useNavigate()
  return () => {
    logout()
    navigate('/login', { replace: true })
  }
}
