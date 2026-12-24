import { useState } from "react"
import type { FormEvent } from "react"

import axios from "axios"
import { Navigate, useNavigate } from "react-router-dom"

import {
  Droplets,
  Eye,
  EyeOff,
  ArrowRight,
  LoaderCircle,
  Activity,
  Sprout,
  ShieldCheck,
  AlertCircle,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

import { useAuth } from "@/hooks/useAuth"
import type { TokenError } from "@/types/auth.types"

export default function LoginPage() {
  const navigate = useNavigate()
  const { login, isAuthenticated, isLoading } = useAuth()

  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState("")

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError("")
    setIsSubmitting(true)

    try {
      await login({ username, password })
      navigate("/", { replace: true })
    } catch (err) {
      if (axios.isAxiosError<TokenError>(err)) {
        if (err.response?.data?.error === "invalid_grant") {
          setError("Invalid username or password.")
        } else if (err.response?.status === 429) {
          setError("Too many attempts. Please wait a minute.")
        } else if (!err.response) {
          setError("Unable to connect to the server.")
        } else {
          setError("Sign in failed. Please try again.")
        }
      } else {
        setError("An unexpected error occurred.")
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoaderCircle className="size-8 animate-spin text-teal-600" />
      </div>
    )
  }

  if (isAuthenticated) {
    return <Navigate to="/" replace />
  }

  return (
    <main className="grid min-h-screen bg-slate-50 lg:grid-cols-[45%_55%]">

      {/* Left branding panel */}
      <section className="relative hidden flex-col justify-between overflow-hidden bg-[#092d36] p-12 text-white lg:flex">

<div className="pointer-events-none absolute -bottom-40 -left-40 size-125 rounded-full border border-teal-700/30 bg-teal-800/20" />
        <div className="relative flex items-center gap-3">
          <Droplets className="size-9 text-teal-300" />
          <span className="text-2xl font-semibold tracking-tight">
            RainHarvest
          </span>
        </div>

        <div className="relative space-y-6">
          <p className="text-xs font-semibold tracking-[0.2em] text-teal-300">
            SMART WATER MANAGEMENT
          </p>

          <h1 className="text-4xl font-semibold leading-tight xl:text-5xl">
            Every drop
            <span className="block text-teal-300">
              makes a difference.
            </span>
          </h1>

          <p className="max-w-md leading-relaxed text-slate-300">
            Monitor, manage and optimize your rainwater
            harvesting system in real time.
          </p>

          <div className="space-y-4 pt-4 text-sm text-slate-200">
            <div className="flex items-center gap-3">
              <Activity className="size-5 text-teal-300" />
              Real-time monitoring
            </div>

            <div className="flex items-center gap-3">
              <Sprout className="size-5 text-teal-300" />
              Intelligent irrigation
            </div>

            <div className="flex items-center gap-3">
              <ShieldCheck className="size-5 text-teal-300" />
              Water quality tracking
            </div>
          </div>
        </div>

        <p className="relative text-xs text-slate-400">
          RainHarvest · Sustainable by design
        </p>
      </section>

      {/* Right login panel */}
      <section className="flex items-center justify-center px-6 py-12">

        <div className="w-full max-w-sm space-y-8">

          <div className="space-y-3">
            <div className="flex size-12 items-center justify-center rounded-xl bg-teal-100">
              <Droplets className="size-6 text-teal-700" />
            </div>

            <h2 className="text-3xl font-semibold tracking-tight text-slate-900">
              Welcome back
            </h2>

            <p className="text-sm text-slate-500">
              Sign in to your RainHarvest account.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">

            {error && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
              >
                <AlertCircle className="size-4 shrink-0" />
                {error}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="username" className="text-slate-700">
                Username
              </Label>

              <Input
                id="username"
                placeholder="Enter your username"
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                disabled={isSubmitting}
                required
                className="h-11 bg-white text-slate-900"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password" className="text-slate-700">
                Password
              </Label>

              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={isSubmitting}
                  required
                  className="h-11 bg-white pr-11 text-slate-900"
                />

                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? (
                    <EyeOff className="size-4" />
                  ) : (
                    <Eye className="size-4" />
                  )}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              disabled={isSubmitting}
              className="h-11 w-full gap-2 bg-teal-700 text-white hover:bg-teal-800"
            >
              {isSubmitting ? (
                <>
                  <LoaderCircle className="size-4 animate-spin" />
                  Signing in...
                </>
              ) : (
                <>
                  Sign in
                  <ArrowRight className="size-4" />
                </>
              )}
            </Button>

          </form>

          <p className="text-center text-xs text-slate-400">
            RainHarvest · Smart Water Management
          </p>

        </div>
      </section>
    </main>
  )
}