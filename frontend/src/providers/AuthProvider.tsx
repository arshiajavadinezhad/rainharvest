import { useState, useEffect, useCallback } from "react"
import type { ReactNode } from "react"

import { useQueryClient } from "@tanstack/react-query"

import { AuthContext } from "@/providers/auth-context"
import { authApi } from "@/api/auth.api"
import { TOKEN_KEY } from "@/api/client"

import type {
  CurrentUser,
  LoginRequest,
} from "@/types/auth.types"

interface AuthProviderProps {
  children: ReactNode
}

export function AuthProvider({
  children,
}: AuthProviderProps) {
  const queryClient = useQueryClient()

  const [user, setUser] = useState<CurrentUser | null>(null)

  const [token, setToken] = useState<string | null>(
    () => sessionStorage.getItem(TOKEN_KEY)
  )

  const [isLoading, setIsLoading] = useState(true)

  const logout = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY)
    // Cached responses belong to this user; the next one must not see them.
    queryClient.clear()
    setToken(null)
    setUser(null)
  }, [queryClient])

  useEffect(() => {
    let active = true

    async function initializeAuth() {
      try {
        const storedToken = sessionStorage.getItem(TOKEN_KEY)

        if (storedToken) {
          const currentUser = await authApi.getCurrentUser()

          if (active) {
            setUser(currentUser)
          }
        }
      } catch {
        if (active) {
          logout()
        }
      } finally {
        if (active) {
          setIsLoading(false)
        }
      }
    }

    void initializeAuth()

    window.addEventListener(
      "rainharvest:unauthorized",
      logout
    )

    return () => {
      active = false

      window.removeEventListener(
        "rainharvest:unauthorized",
        logout
      )
    }
  }, [logout])

  async function login(credentials: LoginRequest) {
    const response = await authApi.login(credentials)

    sessionStorage.setItem(
      TOKEN_KEY,
      response.access_token
    )

    try {
      const currentUser = await authApi.getCurrentUser()

      setToken(response.access_token)
      setUser(currentUser)
    } catch (error) {
      logout()
      throw error
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: Boolean(token && user),
        isLoading,
        isAdmin: user?.role === "Admin",
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}